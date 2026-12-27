import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import client from './db.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

// CONFIGURACIÓN PARA VERCEL
const PORT = process.env.PORT || 3000;

// La clave secreta SOLO puede venir de la variable de entorno.
// Si falta, el servidor no arranca (mejor eso que usar una clave pública escrita en el código).
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    throw new Error('Falta la variable de entorno JWT_SECRET');
}

// --- GUARDIA DE SEGURIDAD ---
// Se ejecuta ANTES de las rutas privadas. Revisa el "token" que el frontend manda
// en el header "Authorization: Bearer <token>". Si es válido, guarda el id del usuario
// en req.userId. Así el servidor sabe QUIÉN es, sin fiarse de lo que diga el frontend.
const requireAuth = (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({ error: 'Login required' });
    }

    try {
        const payload = jwt.verify(token, JWT_SECRET);
        req.userId = payload.userId;
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Session expired, please log in again' });
    }
};

// Evita que un usuario pida datos de otro cambiando el id en la dirección
const mustBeSameUser = (req, res, next) => {
    if (String(req.params.userId) !== String(req.userId)) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    next();
};

// --- 1. RUTA DE REGISTRO ---
app.post('/api/register', async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
        return res.status(400).json({ error: "Username, email and password are required" });
    }
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const query = 'INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email';
        const result = await client.query(query, [username, email, hashedPassword]);
        res.status(201).json(result.rows[0]);
    } catch (err) {
        if (err.code === '23505') {
            return res.status(400).json({ error: "E-mail or Username already exists" });
        }
        console.error('Error registrando usuario:', err.message, err.code);
        res.status(500).json({ error: "Could not register user" });
    }
});

// --- 2. RUTA DE LOGIN ---
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await client.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (user && await bcrypt.compare(password, user.password)) {
            const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '2h' });
            res.json({
                message: "Welcome!",
                token,
                user: { id: user.id, username: user.username }
            });
        } else {
            res.status(401).json({ error: "Credenciales incorrectas" });
        }
    } catch (err) {
        console.error('Error en login:', err.message, err.code);
        res.status(500).json({ error: "Error en el servidor" });
    }
});

// --- 3. RUTA DE TAREAS (privadas: requieren login) ---
app.get('/api/tasks/:userId', requireAuth, mustBeSameUser, async (req, res) => {
    try {
        // Usamos req.userId (el del token), no lo que venga en la dirección
        const query = 'SELECT * FROM tasks WHERE user_id = $1 OR user_id IS NULL ORDER BY id ASC';
        const result = await client.query(query, [req.userId]);
        res.json(result.rows);
    } catch (err) {
        console.error('Error obteniendo tareas:', err.message, err.code);
        res.status(500).json({ error: "Error al obtener tareas" });
    }
});

app.post('/api/tasks', requireAuth, async (req, res) => {
    const { text, completed } = req.body;
    if (typeof text !== 'string' || text.trim() === '') {
        return res.status(400).json({ error: 'Task text is required' });
    }
    try {
        // El dueño de la tarea es SIEMPRE el usuario del token
        const query = 'INSERT INTO tasks (text, completed, user_id) VALUES ($1, $2, $3) RETURNING *';
        const result = await client.query(query, [text.trim(), completed || false, req.userId]);
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Error guardando tarea:', err.message, err.code);
        res.status(500).json({ error: 'No se pudo guardar la tarea' });
    }
});

// --- Registro para tareas completadas : ----- FALTA TERMINAR ESTO !
// (Corregido el error de variables: antes usaba "user_id" que no existía)
app.post('/api/tasks/complete', requireAuth, async (req, res) => {
    const { taskId, taskText } = req.body;

    try {
        // 1 Agrego en el historial
        const historyQuery = `
        INSERT INTO task_history (task_name, user_id)
        VALUES ($1, $2) RETURNING *
        `;
        await client.query(historyQuery, [taskText, req.userId]);

        // 2 Borro la tarea de la lista de pendientes (solo si es del usuario)
        await client.query(
            'DELETE FROM tasks WHERE id = $1 AND user_id = $2',
            [taskId, req.userId]
        );
        res.json({ message: "Tarea completada y guardada en el historial" });
    } catch (err) {
        console.error('Error completando tarea:', err.message, err.code);
        res.status(500).json({ error: "Error al completar la tarea" });
    }
});

// --- 4. ELIMINAR TAREA ---
app.delete('/api/tasks/:taskId', requireAuth, async (req, res) => {
    const { taskId } = req.params;
    try {
        // Solo borramos si la tarea le pertenece al usuario del token
        const result = await client.query(
            'DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id',
            [taskId, req.userId]
        );
        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Task not found or not yours" });
        }
        res.json({ message: "Task deleted" });
    } catch (err) {
        console.error('Error borrando tarea:', err.message, err.code);
        res.status(500).json({ error: "Could not delete the task" });
    }
});

// --- 5. DESAFÍOS EN GRUPO ---
const generateJoinCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();

app.post('/api/challenges', requireAuth, async (req, res) => {
    const { name, description, princess, days, money, winners } = req.body;
    const creator_id = req.userId; // el creador es siempre el usuario del token
    const join_code = generateJoinCode();
    try {
        const challengeQuery = `
            INSERT INTO challenges (name, description, princess, days, money, winners, creator_id, join_code)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`;
        const newChallenge = await client.query(challengeQuery, [name, description, princess, days, money, winners, creator_id, join_code]);
        const challengeId = newChallenge.rows[0].id;

        await client.query('INSERT INTO user_challenges (user_id, challenge_id) VALUES ($1, $2)', [creator_id, challengeId]);
        res.status(201).json(newChallenge.rows[0]);
    } catch (err) {
        console.error('Error creando desafío:', err.message, err.code);
        res.status(500).json({ error: "Error al crear el desafío" });
    }
});

app.post('/api/challenges/join', requireAuth, async (req, res) => {
    const { join_code } = req.body;
    try {
        const challengeSearch = await client.query('SELECT id FROM challenges WHERE join_code = $1', [join_code]);
        if (challengeSearch.rows.length === 0) return res.status(404).json({ error: "Código no encontrado" });

        const challenge_id = challengeSearch.rows[0].id;
        await client.query('INSERT INTO user_challenges (user_id, challenge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.userId, challenge_id]);
        res.json({ message: "¡Te has unido con éxito!", challenge_id });
    } catch (err) {
        console.error('Error uniéndose al desafío:', err.message, err.code);
        res.status(500).json({ error: "No pudiste unirte al desafío" });
    }
});

app.get('/api/my-challenges/:userId', requireAuth, mustBeSameUser, async (req, res) => {
    try {
        const query = `
            SELECT c.* FROM challenges c
            JOIN user_challenges uc ON c.id = uc.challenge_id
            WHERE uc.user_id = $1
            ORDER BY c.created_at DESC`;
        const result = await client.query(query, [req.userId]);
        res.json(result.rows);
    } catch (err) {
        console.error('Error obteniendo desafíos:', err.message, err.code);
        res.status(500).json({ error: "Not possible get your challenges" });
    }
});

// Solo pueden ver los participantes quienes participan del desafío
const mustBeMember = async (req, res, next) => {
    const challengeId = req.params.challengeId || req.body.challenge_id;
    try {
        const member = await client.query(
            'SELECT 1 FROM user_challenges WHERE user_id = $1 AND challenge_id = $2',
            [req.userId, challengeId]
        );
        if (member.rows.length === 0) {
            return res.status(403).json({ error: 'You are not part of this challenge' });
        }
        next();
    } catch (err) {
        console.error('Error verificando participante:', err.message, err.code);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

app.get('/api/challenge-players/:challengeId', requireAuth, mustBeMember, async (req, res) => {
    const { challengeId } = req.params;
    try {
        const query = `
            SELECT u.username, uc.is_eliminated,
            (SELECT COUNT(*) FROM challenge_submissions cs WHERE cs.user_id = u.id AND cs.challenge_id = $1) as points
            FROM users u
            JOIN user_challenges uc ON u.id = uc.user_id
            WHERE uc.challenge_id = $1`;
        const result = await client.query(query, [challengeId]);
        res.json(result.rows);
    } catch (err) {
        console.error('Error obteniendo participantes:', err.message, err.code);
        res.status(500).json({ error: "Error al obtener participantes" });
    }
});

app.post('/api/submit-proof', requireAuth, mustBeMember, async (req, res) => {
    const { challenge_id } = req.body;
    try {
        await client.query('INSERT INTO challenge_submissions (challenge_id, user_id) VALUES ($1, $2)', [challenge_id, req.userId]);
        res.json({ message: "Punto sumado con éxito" });
    } catch (err) {
        if (err.code === '23505') {
            res.status(400).json({ error: "Ya subiste tu prueba por hoy" });
        } else {
            console.error('Error guardando progreso:', err.message, err.code);
            res.status(500).json({ error: "Error al guardar el progreso" });
        }
    }
});

// ESCUCHA DEL SERVIDOR (Solo para local)
if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`🚀 Server corriendo en puerto ${PORT}`);
    });
}

// EXPORTAR PARA VERCEL
export default app;