import { Router } from 'express';
import { sendSuccess } from '../utils/response.js';

const router = Router();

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