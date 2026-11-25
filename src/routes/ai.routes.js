import { Router } from 'express';
import { sendSuccess } from '../utils/response.js';

const router = Router();

router.post('/parse-transaction', (req, res) =>
  sendSuccess(res, { message: 'Parse transaksi AI (placeholder)', data: req.body })
);
router.get('/logs', (req, res) =>
  sendSuccess(res, { message: 'Riwayat log AI (placeholder)', data: [] })
);

export default router;