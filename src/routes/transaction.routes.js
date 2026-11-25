import { Router } from 'express';
import { sendSuccess } from '../utils/response.js';

const router = Router();

router.post('/', (req, res) =>
  sendSuccess(res, { statusCode: 201, message: 'Transaksi dicatat (placeholder)', data: req.body })
);
router.get('/', (req, res) =>
  sendSuccess(res, { message: 'Riwayat transaksi (placeholder)', data: [] })
);
router.get('/:id', (req, res) =>
  sendSuccess(res, { message: `Detail transaksi ${req.params.id} (placeholder)`, data: {} })
);

export default router;