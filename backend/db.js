import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg; // Cambiamos Client por Pool
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false, // Obligatorio para Neon
    },
});

// En lugar de client.connect(), el pool se maneja solo.
// Pero podemos probar la conexión así:
pool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.error('Error conectando a Neon:', err.stack);
    } else {
        console.log('Conectado a Neon exitosamente');
    }
});

export default pool;