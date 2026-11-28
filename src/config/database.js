import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => {
  console.error('[DB ERROR] Koneksi pool terputus secara tidak terduga:', err.message);
});

export const testDatabaseConnection = async () => {
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT NOW() AS server_time');
    return result.rows[0].server_time;
  } finally {
    client.release();
  }
};

export default pool;