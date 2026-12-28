import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import client from './db.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' })); // fotos de prueba comprimidas (~100-300 KB)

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
            const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '30d' });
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
// Reglas: cada día cumplido suma points_per_day (3) puntos. Día sin check-in = 0 (automático).
// Los días se cuentan con la hora de Israel (APP_TZ), no con la del servidor.
const APP_TZ = process.env.APP_TZ || 'Asia/Jerusalem';

// Fecha de HOY en formato YYYY-MM-DD, según la hora de Israel
const todayStr = () =>
    new Intl.DateTimeFormat('en-CA', {
        timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());

const toUTC = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
};
const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
const addDays = (s, n) => new Date(toUTC(s) + n * 86400000).toISOString().slice(0, 10);

// Estado del desafío: todavía no empezó (upcoming), en curso (active) o terminado (finished)
const getState = (challenge, today) => {
    const days = challenge.days || 1;
    const start = challenge.start_date || today;
    const diff = daysBetween(start, today);
    const ends_on = addDays(start, days - 1);
    if (diff < 0) return { status: 'upcoming', day_number: 0, starts_in_days: -diff, start_date: start, ends_on };
    if (diff >= days) return { status: 'finished', day_number: days, starts_in_days: 0, start_date: start, ends_on };
    return { status: 'active', day_number: diff + 1, starts_in_days: 0, start_date: start, ends_on };
};

// Calcula quién gana y cuánto le toca a cada uno (pozo repartido entre los ganadores)
const computeResults = (members, challenge) => {
    const pool = Number(challenge.money) * members.length;
    const ranked = [...members].sort((a, b) => b.points - a.points);
    if (ranked.length === 0 || ranked[0].points === 0) {
        // Nadie cumplió ningún día: cada uno recupera lo suyo
        return { refund: true, pool, winners: [] };
    }
    const winnersCount = Math.max(1, Math.min(challenge.winners || 1, ranked.length));
    const cutoff = ranked[winnersCount - 1].points;
    // Los empatados en el último puesto ganador también entran y se reparten el premio
    const winners = ranked.filter((m) => m.points >= cutoff && m.points > 0);
    const share = Math.round((pool / winners.length) * 100) / 100;
    return {
        refund: false,
        pool,
        winners: winners.map((w) => ({ user_id: w.user_id, username: w.username, amount: share }))
    };
};

const CHALLENGE_COLUMNS = `
    c.id, c.name, c.description, c.princess AS max_players, c.days, c.money, c.winners,
    c.creator_id, c.join_code, c.points_per_day, c.type,
    to_char(c.start_date, 'YYYY-MM-DD') AS start_date`;

const validChallengeId = (req, res, next) => {
    if (!/^\d+$/.test(req.params.challengeId)) {
        return res.status(400).json({ error: 'Invalid challenge id' });
    }
    next();
};

// Solo pueden ver y participar los integrantes del desafío
const mustBeMember = async (req, res, next) => {
    try {
        const member = await client.query(
            'SELECT 1 FROM user_challenges WHERE user_id = $1 AND challenge_id = $2',
            [req.userId, req.params.challengeId]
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

const generateJoinCode = () => Math.random().toString(36).substring(2, 8).toUpperCase();

// Crear desafío
app.post('/api/challenges', requireAuth, async (req, res) => {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const days = parseInt(req.body.days, 10);
    const money = Number(req.body.money);
    const maxPlayers = parseInt(req.body.princess, 10);
    const winners = parseInt(req.body.winners, 10) || 1;
    const type = ['sport', 'instagram'].includes(req.body.type) ? req.body.type : 'sport';

    if (!name || name.length > 100) return res.status(400).json({ error: 'Give the challenge a name (max 100 characters)' });
    if (!Number.isInteger(days) || days < 1 || days > 365) return res.status(400).json({ error: 'Days must be between 1 and 365' });
    if (!Number.isFinite(money) || money < 0 || money > 10000) return res.status(400).json({ error: 'Entry fee must be between 0 and 10000' });
    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 50) return res.status(400).json({ error: 'Players must be between 2 and 50' });

    const today = todayStr();
    const start_date = req.body.start === 'tomorrow' ? addDays(today, 1) : today;

    try {
        let challenge = null;
        // El código de invitación es único: si justo se repite, probamos con otro
        for (let attempt = 0; attempt < 5 && !challenge; attempt++) {
            try {
                const result = await client.query(
                    `INSERT INTO challenges (name, description, princess, days, money, winners, creator_id, join_code, start_date, type)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10) RETURNING id, join_code`,
                    [name, description, maxPlayers, days, money, Math.min(winners, maxPlayers), req.userId, generateJoinCode(), start_date, type]
                );
                challenge = result.rows[0];
            } catch (err) {
                if (err.code !== '23505') throw err;
            }
        }
        if (!challenge) return res.status(500).json({ error: 'Could not generate an invite code, try again' });

        await client.query('INSERT INTO user_challenges (user_id, challenge_id) VALUES ($1, $2)', [req.userId, challenge.id]);
        res.status(201).json(challenge);
    } catch (err) {
        console.error('Error creando desafío:', err.message, err.code);
        res.status(500).json({ error: 'Error al crear el desafío' });
    }
});

// Unirse con código
app.post('/api/challenges/join', requireAuth, async (req, res) => {
    const code = String(req.body.join_code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Enter the invite code' });

    try {
        const found = await client.query(
            `SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.join_code = $1`,
            [code]
        );
        if (found.rows.length === 0) return res.status(404).json({ error: 'Code not found' });
        const challenge = found.rows[0];

        const already = await client.query(
            'SELECT 1 FROM user_challenges WHERE user_id = $1 AND challenge_id = $2',
            [req.userId, challenge.id]
        );
        if (already.rows.length > 0) {
            return res.json({ challenge_id: challenge.id, already_joined: true });
        }

        if (getState(challenge, todayStr()).status === 'finished') {
            return res.status(400).json({ error: 'This challenge is already over' });
        }

        if (challenge.max_players > 0) {
            const count = await client.query('SELECT COUNT(*)::int AS n FROM user_challenges WHERE challenge_id = $1', [challenge.id]);
            if (count.rows[0].n >= challenge.max_players) {
                return res.status(400).json({ error: 'This group is full' });
            }
        }

        await client.query(
            'INSERT INTO user_challenges (user_id, challenge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [req.userId, challenge.id]
        );
        res.json({ challenge_id: challenge.id, already_joined: false });
    } catch (err) {
        console.error('Error uniéndose al desafío:', err.message, err.code);
        res.status(500).json({ error: 'Could not join the challenge' });
    }
});

// Mis desafíos (con resumen de cada uno)
app.get('/api/my-challenges/:userId', requireAuth, mustBeSameUser, async (req, res) => {
    const today = todayStr();
    try {
        const result = await client.query(
            `SELECT ${CHALLENGE_COLUMNS},
                (SELECT COUNT(*)::int FROM user_challenges x WHERE x.challenge_id = c.id) AS members,
                (SELECT COUNT(*)::int FROM challenge_submissions s
                    WHERE s.challenge_id = c.id AND s.user_id = $1 AND s.status = 'completed') AS my_check_ins,
                (SELECT s.status FROM challenge_submissions s
                    WHERE s.challenge_id = c.id AND s.user_id = $1
                    AND s.submitted_at = $2::date) AS today_status
             FROM challenges c
             JOIN user_challenges uc ON uc.challenge_id = c.id AND uc.user_id = $1
             ORDER BY c.created_at DESC`,
            [req.userId, today]
        );
        res.json(result.rows.map((c) => ({
            id: c.id,
            name: c.name,
            description: c.description,
            join_code: c.join_code,
            days: c.days,
            money: Number(c.money),
            max_players: c.max_players,
            members: c.members,
            is_creator: c.creator_id === req.userId,
            my_points: c.my_check_ins * c.points_per_day,
            checked_in_today: c.today_status === 'completed',
            today_status: c.today_status,
            type: c.type,
            ...getState(c, today)
        })));
    } catch (err) {
        console.error('Error obteniendo desafíos:', err.message, err.code);
        res.status(500).json({ error: 'Not possible get your challenges' });
    }
});

// Pantalla del grupo: datos del desafío, integrantes con puntos, pozo y resultados
app.get('/api/challenges/:challengeId', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    const today = todayStr();
    const { challengeId } = req.params;
    try {
        const found = await client.query(`SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.id = $1`, [challengeId]);
        if (found.rows.length === 0) return res.status(404).json({ error: 'Challenge not found' });
        const c = found.rows[0];

        const rows = await client.query(
            `SELECT u.id AS user_id, u.username, uc.paid,
                    COUNT(cs.id)::int AS check_ins,
                    (SELECT t.status FROM challenge_submissions t
                        WHERE t.challenge_id = uc.challenge_id AND t.user_id = uc.user_id
                        AND t.submitted_at = $2::date) AS today_status
             FROM user_challenges uc
             JOIN users u ON u.id = uc.user_id
             LEFT JOIN challenge_submissions cs
                    ON cs.challenge_id = uc.challenge_id AND cs.user_id = uc.user_id AND cs.status = 'completed'
             WHERE uc.challenge_id = $1
             GROUP BY u.id, u.username, uc.id
             ORDER BY uc.joined_at ASC`,
            [challengeId, today]
        );

        // Racha: días seguidos con prueba aprobada (si hoy todavía no cumplió, cuenta desde ayer)
        const doneDays = await client.query(
            `SELECT user_id, to_char(submitted_at, 'YYYY-MM-DD') AS d FROM challenge_submissions
             WHERE challenge_id = $1 AND status = 'completed'`, [challengeId]);
        const daysByUser = {};
        doneDays.rows.forEach((r) => { (daysByUser[r.user_id] = daysByUser[r.user_id] || new Set()).add(r.d); });
        const streakOf = (userId) => {
            const set = daysByUser[userId];
            if (!set) return 0;
            let cursor = set.has(today) ? today : addDays(today, -1);
            let n = 0;
            while (set.has(cursor)) { n++; cursor = addDays(cursor, -1); }
            return n;
        };

        const members = rows.rows
            .map((m) => ({
                user_id: m.user_id,
                username: m.username,
                points: m.check_ins * c.points_per_day,
                check_ins: m.check_ins,
                checked_in_today: m.today_status === 'completed',
                today_status: m.today_status,
                streak: streakOf(m.user_id),
                paid: m.paid,
                is_me: m.user_id === req.userId,
                is_creator: m.user_id === c.creator_id
            }))
            .sort((a, b) => b.points - a.points || a.username.localeCompare(b.username));

        const state = getState(c, today);
        const perPlayer = Number(c.money);
        const paidCount = members.filter((m) => m.paid).length;
        const me = members.find((m) => m.is_me);

        res.json({
            id: c.id,
            name: c.name,
            description: c.description,
            join_code: c.join_code,
            days: c.days,
            max_players: c.max_players,
            winners: c.winners,
            points_per_day: c.points_per_day,
            is_creator: c.creator_id === req.userId,
            ...state,
            today,
            pool: {
                per_player: perPlayer,
                players: members.length,
                total: perPlayer * members.length,
                paid_count: paidCount,
                paid_total: perPlayer * paidCount
            },
            type: c.type,
            me: { points: me.points, checked_in_today: me.checked_in_today, today_status: me.today_status },
            to_vote: (await client.query(
                `SELECT COUNT(*)::int AS n FROM challenge_submissions s
                 WHERE s.challenge_id = $1 AND s.status = 'pending' AND s.user_id <> $2
                 AND NOT EXISTS (SELECT 1 FROM submission_votes v WHERE v.submission_id = s.id AND v.voter_id = $2)`,
                [challengeId, req.userId])).rows[0].n,
            members,
            results: state.status === 'finished' ? computeResults(members, c) : null
        });
    } catch (err) {
        console.error('Error obteniendo el grupo:', err.message, err.code);
        res.status(500).json({ error: 'Error al obtener el grupo' });
    }
});

// --- PRUEBAS CON FOTO + VOTACIÓN DE AMIGOS ---
// Quien cumple sube una foto (captura del reloj o del tiempo de pantalla). Queda "pending"
// hasta que los demás integrantes la aprueban. Solo las pruebas "completed" suman puntos.
const IMAGE_PREFIX = 'data:image/jpeg;base64,';
const MAX_IMAGE_CHARS = 700000; // ~500 KB; el frontend comprime a ~100-300 KB

// Cuántas aprobaciones hacen falta según cuántos "otros" pueden votar
const neededApprovals = (others) => Math.max(1, Math.ceil(others / 2));

// Recalcula el estado de una prueba según los votos
const resolveSubmission = async (submissionId, challengeId, ownerId) => {
    const members = await client.query('SELECT COUNT(*)::int AS n FROM user_challenges WHERE challenge_id = $1', [challengeId]);
    const others = members.rows[0].n - 1;
    const votes = await client.query(
        `SELECT COUNT(*) FILTER (WHERE approve)::int AS yes, COUNT(*) FILTER (WHERE NOT approve)::int AS no
         FROM submission_votes WHERE submission_id = $1`, [submissionId]);
    const { yes, no } = votes.rows[0];
    const needed = neededApprovals(others);
    let status = 'pending';
    if (yes >= needed) status = 'completed';
    else if (no > others - needed) status = 'rejected';
    await client.query("UPDATE challenge_submissions SET status = $1 WHERE id = $2 AND status = 'pending'", [status, submissionId]);
    return status;
};

// "Cumplí hoy": sube la foto de prueba (una por día)
app.post('/api/challenges/:challengeId/checkin', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    const today = todayStr();
    const { challengeId } = req.params;
    const image = req.body.image;
    if (typeof image !== 'string' || !image.startsWith(IMAGE_PREFIX) || image.length > MAX_IMAGE_CHARS) {
        return res.status(400).json({ error: 'Upload a photo as proof (JPEG, not too big)' });
    }
    try {
        const found = await client.query(`SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.id = $1`, [challengeId]);
        if (found.rows.length === 0) return res.status(404).json({ error: 'Challenge not found' });
        const c = found.rows[0];
        const state = getState(c, today);

        if (state.status === 'upcoming') return res.status(400).json({ error: `This challenge starts on ${state.start_date}` });
        if (state.status === 'finished') return res.status(400).json({ error: 'This challenge is over' });

        // Si la prueba de hoy fue rechazada, se puede volver a enviar otra
        await client.query(
            "DELETE FROM challenge_submissions WHERE challenge_id = $1 AND user_id = $2 AND submitted_at = $3::date AND status = 'rejected'",
            [challengeId, req.userId, today]
        );

        const members = await client.query('SELECT COUNT(*)::int AS n FROM user_challenges WHERE challenge_id = $1', [challengeId]);
        // Si estás solo en el grupo nadie puede votar: se aprueba sola (útil para probar)
        const status = members.rows[0].n === 1 ? 'completed' : 'pending';

        const inserted = await client.query(
            `INSERT INTO challenge_submissions (challenge_id, user_id, submitted_at, status)
             VALUES ($1, $2, $3::date, $4)
             ON CONFLICT (challenge_id, user_id, submitted_at) DO NOTHING
             RETURNING id`,
            [challengeId, req.userId, today, status]
        );
        if (inserted.rows.length === 0) return res.status(400).json({ error: 'You already sent your proof today' });

        try {
            await client.query('INSERT INTO submission_proofs (submission_id, image) VALUES ($1, $2)', [inserted.rows[0].id, image]);
        } catch (err) {
            await client.query('DELETE FROM challenge_submissions WHERE id = $1', [inserted.rows[0].id]);
            throw err;
        }
        res.json({
            status,
            message: status === 'completed' ? `+${c.points_per_day} points` : 'Proof sent. Waiting for your friends to approve it',
            points_added: status === 'completed' ? c.points_per_day : 0
        });
    } catch (err) {
        console.error('Error guardando check-in:', err.message, err.code);
        res.status(500).json({ error: 'Error al guardar el progreso' });
    }
});

// Retirar la prueba de hoy (solo si todavía no fue aprobada)
app.delete('/api/challenges/:challengeId/checkin', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    const today = todayStr();
    const { challengeId } = req.params;
    try {
        const found = await client.query(`SELECT ${CHALLENGE_COLUMNS} FROM challenges c WHERE c.id = $1`, [challengeId]);
        if (found.rows.length === 0) return res.status(404).json({ error: 'Challenge not found' });
        if (getState(found.rows[0], today).status !== 'active') {
            return res.status(400).json({ error: 'You can only undo while the challenge is running' });
        }
        const mine = await client.query(
            'SELECT id, status FROM challenge_submissions WHERE challenge_id = $1 AND user_id = $2 AND submitted_at = $3::date',
            [challengeId, req.userId, today]
        );
        if (mine.rows.length === 0) return res.status(404).json({ error: 'You have no proof today' });
        const members = await client.query('SELECT COUNT(*)::int AS n FROM user_challenges WHERE challenge_id = $1', [challengeId]);
        if (mine.rows[0].status === 'completed' && members.rows[0].n > 1) {
            return res.status(400).json({ error: 'An approved proof cannot be undone' });
        }
        await client.query('DELETE FROM challenge_submissions WHERE id = $1', [mine.rows[0].id]);
        res.json({ message: 'Proof removed' });
    } catch (err) {
        console.error('Error deshaciendo check-in:', err.message, err.code);
        res.status(500).json({ error: 'Error al deshacer el check-in' });
    }
});

// Pruebas de otros integrantes que esperan mi voto (con la foto)
app.get('/api/challenges/:challengeId/proofs', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    try {
        const result = await client.query(
            `SELECT s.id, to_char(s.submitted_at, 'YYYY-MM-DD') AS day, u.username, p.image
             FROM challenge_submissions s
             JOIN users u ON u.id = s.user_id
             JOIN submission_proofs p ON p.submission_id = s.id
             WHERE s.challenge_id = $1 AND s.status = 'pending' AND s.user_id <> $2
             AND NOT EXISTS (SELECT 1 FROM submission_votes v WHERE v.submission_id = s.id AND v.voter_id = $2)
             ORDER BY s.id ASC LIMIT 10`,
            [req.params.challengeId, req.userId]
        );
        res.json(result.rows);
    } catch (err) {
        console.error('Error obteniendo pruebas:', err.message, err.code);
        res.status(500).json({ error: 'Could not load proofs' });
    }
});

// Votar una prueba (aprobar o rechazar). No se puede votar la propia.
app.post('/api/challenges/:challengeId/proofs/:submissionId/vote', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    const { challengeId, submissionId } = req.params;
    if (!/^\d+$/.test(submissionId)) return res.status(400).json({ error: 'Invalid proof id' });
    if (typeof req.body.approve !== 'boolean') return res.status(400).json({ error: 'approve must be true or false' });
    try {
        const found = await client.query(
            'SELECT id, user_id, status FROM challenge_submissions WHERE id = $1 AND challenge_id = $2',
            [submissionId, challengeId]
        );
        if (found.rows.length === 0) return res.status(404).json({ error: 'Proof not found' });
        const sub = found.rows[0];
        if (sub.user_id === req.userId) return res.status(400).json({ error: 'You cannot vote your own proof' });
        if (sub.status !== 'pending') return res.status(400).json({ error: 'This proof was already decided' });

        await client.query(
            `INSERT INTO submission_votes (submission_id, voter_id, approve) VALUES ($1, $2, $3)
             ON CONFLICT (submission_id, voter_id) DO UPDATE SET approve = EXCLUDED.approve`,
            [submissionId, req.userId, req.body.approve]
        );
        const status = await resolveSubmission(submissionId, challengeId, sub.user_id);
        res.json({ status });
    } catch (err) {
        console.error('Error votando:', err.message, err.code);
        res.status(500).json({ error: 'Could not save your vote' });
    }
});

// El creador marca quién ya pagó su parte del pozo (por Bit, efectivo, etc.)
app.patch('/api/challenges/:challengeId/members/:userId/paid', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    const { challengeId, userId } = req.params;
    if (typeof req.body.paid !== 'boolean') return res.status(400).json({ error: 'paid must be true or false' });
    if (!/^\d+$/.test(userId)) return res.status(400).json({ error: 'Invalid user id' });
    try {
        const found = await client.query('SELECT creator_id FROM challenges WHERE id = $1', [challengeId]);
        if (found.rows.length === 0) return res.status(404).json({ error: 'Challenge not found' });
        if (found.rows[0].creator_id !== req.userId) {
            return res.status(403).json({ error: 'Only the creator can mark payments' });
        }
        const updated = await client.query(
            'UPDATE user_challenges SET paid = $1 WHERE challenge_id = $2 AND user_id = $3 RETURNING paid',
            [req.body.paid, challengeId, userId]
        );
        if (updated.rows.length === 0) return res.status(404).json({ error: 'Member not found' });
        res.json({ paid: updated.rows[0].paid });
    } catch (err) {
        console.error('Error marcando pago:', err.message, err.code);
        res.status(500).json({ error: 'Could not update payment' });
    }
});

// --- FOTOS DEL GRUPO (muro) ---
// Devuelve las pruebas aprobadas, de a 6, de la más nueva a la más vieja
app.get('/api/challenges/:challengeId/wall', requireAuth, validChallengeId, mustBeMember, async (req, res) => {
    const limit = 6;
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    try {
        const result = await client.query(
            `SELECT s.id, to_char(s.submitted_at, 'YYYY-MM-DD') AS day, u.username, p.image
             FROM challenge_submissions s
             JOIN users u ON u.id = s.user_id
             JOIN submission_proofs p ON p.submission_id = s.id
             WHERE s.challenge_id = $1 AND s.status = 'completed'
             ORDER BY s.submitted_at DESC, s.id DESC
             LIMIT $2 OFFSET $3`,
            [req.params.challengeId, limit + 1, offset]
        );
        res.json({ photos: result.rows.slice(0, limit), has_more: result.rows.length > limit });
    } catch (err) {
        console.error('Error obteniendo el muro:', err.message, err.code);
        res.status(500).json({ error: 'Could not load photos' });
    }
});

// --- RECORDATORIOS (notificaciones push) ---
const pushConfigured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

const getWebPush = async () => {
    // En las pruebas se puede reemplazar el envío real con app.set('pushSender', ...)
    if (app.get('pushSender')) return { sendNotification: app.get('pushSender') };
    const mod = await import('web-push');
    const webpush = mod.default || mod; // según la versión del paquete (ESM o CommonJS)
    webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || 'mailto:noreply@example.com',
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
    );
    return webpush;
};

// Envía una notificación a todos los dispositivos de un usuario; borra los que ya no existen
const sendPushToUser = async (webpush, userId, payload) => {
    const subs = await client.query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [userId]);
    let sent = 0, removed = 0, failed = 0;
    for (const s of subs.rows) {
        try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
            sent++;
        } catch (err) {
            if (err.statusCode === 404 || err.statusCode === 410) {
                await client.query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
                removed++;
            } else {
                console.error('Error enviando push:', err.statusCode, err.message);
                failed++;
            }
        }
    }
    return { sent, removed, failed };
};

// La app pide la clave pública para poder suscribir el celular
app.get('/api/push/public-key', requireAuth, (req, res) => {
    if (!pushConfigured()) return res.status(503).json({ error: 'Reminders are not set up on the server yet' });
    res.json({ key: process.env.VAPID_PUBLIC_KEY });
});

app.post('/api/push/subscribe', requireAuth, async (req, res) => {
    const { endpoint, keys } = req.body || {};
    if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 1000 ||
        !keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
        return res.status(400).json({ error: 'Invalid subscription' });
    }
    try {
        await client.query(
            `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
             ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
            [req.userId, endpoint, keys.p256dh, keys.auth]
        );
        res.json({ subscribed: true });
    } catch (err) {
        console.error('Error guardando suscripción:', err.message, err.code);
        res.status(500).json({ error: 'Could not save reminders' });
    }
});

app.delete('/api/push/subscribe', requireAuth, async (req, res) => {
    const endpoint = req.body && req.body.endpoint;
    if (typeof endpoint !== 'string') return res.status(400).json({ error: 'Invalid subscription' });
    try {
        await client.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [req.userId, endpoint]);
        res.json({ subscribed: false });
    } catch (err) {
        console.error('Error borrando suscripción:', err.message, err.code);
        res.status(500).json({ error: 'Could not turn off reminders' });
    }
});

// Notificación de prueba para vos mismo (para comprobar que funciona)
app.post('/api/push/test', requireAuth, async (req, res) => {
    if (!pushConfigured()) return res.status(503).json({ error: 'Reminders are not set up on the server yet' });
    try {
        const webpush = await getWebPush();
        const r = await sendPushToUser(webpush, req.userId, { title: 'AntiPrincess 👑', body: 'Reminders are on! 💪', url: '/groupPrincess' });
        res.json(r);
    } catch (err) {
        console.error('Error en push de prueba:', err.message);
        res.status(500).json({ error: 'Could not send the test' });
    }
});

// Lo llama Vercel todos los días (ver "crons" en vercel.json). Protegido con CRON_SECRET.
app.get('/api/cron/reminders', async (req, res) => {
    if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!pushConfigured()) return res.status(503).json({ error: 'Push is not configured' });
    const today = todayStr();
    try {
        const rows = await client.query(
            `SELECT uc.user_id, c.id, c.name, c.days, to_char(c.start_date, 'YYYY-MM-DD') AS start_date,
                    (SELECT s.status FROM challenge_submissions s
                      WHERE s.challenge_id = c.id AND s.user_id = uc.user_id AND s.submitted_at = $1::date) AS today_status,
                    (SELECT COUNT(*)::int FROM challenge_submissions s
                      WHERE s.challenge_id = c.id AND s.status = 'pending' AND s.user_id <> uc.user_id
                      AND NOT EXISTS (SELECT 1 FROM submission_votes v WHERE v.submission_id = s.id AND v.voter_id = uc.user_id)) AS to_vote
             FROM user_challenges uc
             JOIN challenges c ON c.id = uc.challenge_id
             WHERE uc.user_id IN (SELECT user_id FROM push_subscriptions)`,
            [today]
        );
        const perUser = {};
        for (const r of rows.rows) {
            if (getState(r, today).status !== 'active') continue;
            const u = (perUser[r.user_id] = perUser[r.user_id] || { missing: [], toVote: 0 });
            if (!r.today_status) u.missing.push(r.name);
            u.toVote += r.to_vote;
        }
        const webpush = await getWebPush();
        let users = 0, sent = 0, removed = 0, failed = 0;
        for (const [userId, info] of Object.entries(perUser)) {
            const parts = [];
            if (info.missing.length) parts.push(`Today's proof is missing: ${info.missing.join(', ')}. Send it before midnight! 🔥`);
            if (info.toVote) parts.push(`${info.toVote} friend proof${info.toVote === 1 ? '' : 's'} waiting for your vote 🗳️`);
            if (!parts.length) continue;
            users++;
            const r = await sendPushToUser(webpush, Number(userId), { title: 'AntiPrincess 👑', body: parts.join(' '), url: '/groupPrincess' });
            sent += r.sent; removed += r.removed; failed += r.failed;
        }
        res.json({ today, users, sent, removed, failed });
    } catch (err) {
        console.error('Error en recordatorios:', err.message, err.code);
        res.status(500).json({ error: 'Error sending reminders' });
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