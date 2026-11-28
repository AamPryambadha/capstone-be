import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { createTransactionSchema } from '../validations/transaction.validation.js';
import {
  createTransaction,
  getTransactions,
  getTransactionById,
} from '../controllers/transaction.controller.js';

const router = Router();

router.post('/', validate(createTransactionSchema), createTransaction);
router.get('/', getTransactions);
router.get('/:id', getTransactionById);

export default router;