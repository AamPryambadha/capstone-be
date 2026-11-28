import 'dotenv/config';
import app from './app.js';
import { testDatabaseConnection } from './config/database.js';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    const dbTime = await testDatabaseConnection();
    console.log(`[DB] Terhubung ke PostgreSQL (waktu server DB: ${dbTime})`);

    app.listen(PORT, () => {
      console.log(`[SERVER] Berjalan di http://localhost:${PORT}/api/v1`);
    });
  } catch (error) {
    console.error('[DB] Gagal terhubung ke database:', error.message);
    process.exit(1);
  }
};

startServer();