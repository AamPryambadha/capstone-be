import { Router } from 'express';
import { sendSuccess } from '../utils/response.js';

const router = Router();

// Placeholder sementara sebelum controller & database dihubungkan
router.get('/', (req, res) => sendSuccess(res, { message: 'List produk (placeholder)', data: [] }));
router.get('/:id', (req, res) => sendSuccess(res, { message: `Detail produk ${req.params.id}`, data: {} }));
router.post('/', (req, res) => sendSuccess(res, { statusCode: 201, message: 'Produk ditambahkan', data: req.body }));
router.put('/:id', (req, res) => sendSuccess(res, { message: `Produk ${req.params.id} diperbarui`, data: req.body }));
router.patch('/:id/restock', (req, res) => sendSuccess(res, { message: `Stok produk ${req.params.id} ditambah`, data: req.body }));

export default router;