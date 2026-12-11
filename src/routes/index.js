import { Router } from 'express';
import { sendSuccess, sendError } from '../utils/response.js';
import { testDatabaseConnection } from '../config/database.js';
import { checkAiServiceHealth } from '../services/ai.service.js';
import { checkDsServiceHealth } from '../services/ds.service.js';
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

// GET /api/v1/health/integrations
router.get('/health/integrations', async (req, res) => {
  const [dbStatus, aiStatus, dsStatus] = await Promise.all([
    testDatabaseConnection()
      .then((time) => ({ connected: true, server_time: time }))
      .catch((err) => ({ connected: false, error: err.message })),
    checkAiServiceHealth(),
    checkDsServiceHealth(),
  ]);

  return sendSuccess(res, {
    message: 'Status konektivitas seluruh layanan (Database, AI, dan DS).',
    data: {
      database: dbStatus,
      ai_service: aiStatus,
      ds_dashboard: dsStatus,
    },
  });
});

router.use('/products', productRoutes);
router.use('/transactions', transactionRoutes);
router.use('/ai', aiRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;