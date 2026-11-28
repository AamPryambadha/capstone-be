import { Router } from 'express';
import { sendSuccess, sendError } from '../utils/response.js';
import { testDatabaseConnection } from '../config/database.js';
import productRoutes from './product.routes.js';
import transactionRoutes from './transaction.routes.js';
import aiRoutes from './ai.routes.js';
import dashboardRoutes from './dashboard.routes.js';

const router = Router();

// GET /api/v1/health
router.get('/health', async (req, res) => {
  try {
    await testDatabaseConnection();
    return sendSuccess(res, {
      message: 'Server Backend & Database Toko Listrik Bina Harja berjalan normal.',
      data: {
        service: 'bina-harja-backend',
        database: 'connected',
        uptime_seconds: Math.floor(process.uptime()),
      },
    });
  } catch (error) {
    return sendError(res, {
      statusCode: 503,
      errorCode: 'DATABASE_CONNECTION_ERROR',
      message: 'Server backend aktif, tetapi koneksi ke database gagal.',
      details: [error.message],
    });
  }
});

router.use('/products', productRoutes);
router.use('/transactions', transactionRoutes);
router.use('/ai', aiRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;