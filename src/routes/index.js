import { Router } from 'express';
import { sendSuccess } from '../utils/response.js';
import productRoutes from './product.routes.js';
import transactionRoutes from './transaction.routes.js';
import aiRoutes from './ai.routes.js';
import dashboardRoutes from './dashboard.routes.js';

const router = Router();

// GET /api/v1/health
router.get('/health', (req, res) => {
  return sendSuccess(res, {
    message: 'Server Backend Toko Listrik Bina Harja berjalan normal.',
    data: {
      service: 'bina-harja-backend',
      uptime_seconds: Math.floor(process.uptime()),
    },
  });
});

router.use('/products', productRoutes);
router.use('/transactions', transactionRoutes);
router.use('/ai', aiRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;