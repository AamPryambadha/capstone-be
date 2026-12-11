import { Router } from 'express';
import { sendSuccess } from '../utils/response.js';
import { getDsEmbedConfig } from '../controllers/dashboard.controller.js';

const router = Router();

router.get('/ds-embed', getDsEmbedConfig);
router.get('/summary', (req, res) =>
  sendSuccess(res, { message: 'Ringkasan dashboard (placeholder)', data: {} })
);
router.get('/trends', (req, res) =>
  sendSuccess(res, { message: 'Tren penjualan (placeholder)', data: [] })
);
router.get('/top-products', (req, res) =>
  sendSuccess(res, { message: 'Produk terlaris (placeholder)', data: [] })
);
router.get('/restock-alerts', (req, res) =>
  sendSuccess(res, { message: 'Peringatan restok (placeholder)', data: [] })
);

export default router;