import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import {
  createProductSchema,
  updateProductSchema,
  restockProductSchema,
} from '../validations/product.validation.js';
import {
  getProducts,
  getProductById,
  getProductStockLogs,
  createProduct,
  updateProduct,
  restockProduct,
} from '../controllers/product.controller.js';

const router = Router();

router.get('/', getProducts);
router.get('/:id', getProductById);
router.get('/:id/stock-logs', getProductStockLogs);
router.post('/', validate(createProductSchema), createProduct);
router.put('/:id', validate(updateProductSchema), updateProduct);
router.patch('/:id/restock', validate(restockProductSchema), restockProduct);

export default router;