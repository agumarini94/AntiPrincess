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
const JWT_SECRET = process.env.JWT_SECRET || "mi_clave_secreta_anti_princess";

// --- 1. RUTA DE REGISTRO ---
app.post('/api/register', async (req, res) => {
    const { username, email, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const query = 'INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email';
        const result = await client.query(query, [username, email, hashedPassword]);
        res.status(201).json(result.rows[0]);
    } catch (err) {
        if (err.code === '23505') {
            return res.status(400).json({ error: "E-mail or Username already exists" });
        }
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
        res.status(500).json({ error: "Error en el servidor" });
    }
});

// --- 3. RUTA DE TAREAS ---
app.get('/api/tasks/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const query = 'SELECT * FROM tasks WHERE user_id = $1 OR user_id IS NULL ORDER BY id ASC';
        const result = await client.query(query, [userId]);
        res.json(result.rows);
    } catch (err) {
    console.error('Error obteniendo tareas:', err.message, err.code);
    res.status(500).json({ error: "Error al obtener tareas" });
    }
});

app.post('/api/tasks', async (req, res) => {
    const { text, completed, userId } = req.body;
    try {
        const query = 'INSERT INTO tasks (text, completed, user_id) VALUES ($1, $2, $3) RETURNING *';
        const result = await client.query(query, [text, completed || false, userId]);
        res.status(201).json(result.rows[0]);
    } catch (err) {
    console.error('Error guardando tarea:', err.message, err.code);
    res.status(500).json({ error: 'No se pudo guardar la tarea' });
    }
});

// --- Registro para tareas completadas : ----- FALTA TERMINAR ESTO ! 
app.post('/api/tasks/complete', async (req, res) => {
    const { taskId, userID, taskText } = req.body;

    try {
        //Agrego en el historial que cree en Neon
        const historyQuery = `
        INSERT INTO task_history (task_name, user_id)
        VALUES ($1, $2) RETURNING * 
        `;
        await client.query(historyQuery, [taskText, user_id]);
        
        //2 Borro la tarea de la lista de pendientes
        
        await client.query(
            `
            DELETE FROM tasks WHERE id = $1 AND user_id = $2
            `,
            [taskId, userID]
        );
        res.json({ message: "Tarea completada y guardada en el historial" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Error al completar la tarea" });
    }
});
// --- 4. ELIMINAR TAREA ---
// Recibe el id de la tarea y el userId para verificar que sea el dueño antes de borrar
app.delete('/api/tasks/:taskId', async (req, res) => {
    const { taskId } = req.params;
    const { userId } = req.body; // <-- el frontend nos manda quien esta intentando borrar
    try {
        // Solo borramos si la tarea le pertenece al usuario que lo pide
        const result = await client.query(
            'DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id',
            [taskId, userId]
        );
        if (result.rowCount === 0) {
            // No encontro nada --> o no existe, o no le pertenece al usuario
            return res.status(404).json({ error: "Task not found or not yours" });
        }
        res.json({ message: "Task deleted" });
    } catch (err) {
        res.status(500).json({ error: "Could not delete the task" });
    }
});

// --- 5. DESAFÍOS EN GRUPO ---
const generateJoinCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();

app.post('/api/challenges', async (req, res) => {
    const { name, description, princess, days, money, winners, creator_id } = req.body;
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
        res.status(500).json({ error: "Error al crear el desafío" });
    }
});

app.post('/api/challenges/join', async (req, res) => {
    const { user_id, join_code } = req.body;
    try {
        const challengeSearch = await client.query('SELECT id FROM challenges WHERE join_code = $1', [join_code]);
        if (challengeSearch.rows.length === 0) return res.status(404).json({ error: "Código no encontrado" });

        const challenge_id = challengeSearch.rows[0].id;
        await client.query('INSERT INTO user_challenges (user_id, challenge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user_id, challenge_id]);
        res.json({ message: "¡Te has unido con éxito!", challenge_id });
    } catch (err) {
        res.status(500).json({ error: "No pudiste unirte al desafío" });
    }
});

app.get('/api/my-challenges/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const query = `
            SELECT c.* FROM challenges c
            JOIN user_challenges uc ON c.id = uc.challenge_id
            WHERE uc.user_id = $1
            ORDER BY c.created_at DESC`;
        const result = await client.query(query, [userId]);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: "Not possible get your challenges" });
    }
});

app.get('/api/challenge-players/:challengeId', async (req, res) => {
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
        res.status(500).json({ error: "Error al obtener participantes" });
    }
});

app.post('/api/submit-proof', async (req, res) => {
    const { challenge_id, user_id } = req.body;
    try {
        await client.query('INSERT INTO challenge_submissions (challenge_id, user_id) VALUES ($1, $2)', [challenge_id, user_id]);
        res.json({ message: "Punto sumado con éxito" });
    } catch (err) {
        if (err.code === '23505') {
            res.status(400).json({ error: "Ya subiste tu prueba por hoy" });
        } else {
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