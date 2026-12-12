import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import {
  parseTransactionAiSchema,
  askCatalogAiSchema,
  analyzeSentimentAiSchema,
} from '../validations/ai.validation.js';
import {
  getAiHealth,
  getAiCatalog,
  parseTransaction,
  askCatalog,
  analyzeSentiment,
  getAiLogs,
  getAiLogById,
} from '../controllers/ai.controller.js';

const router = Router();

router.get('/health', getAiHealth);
router.get('/catalog', getAiCatalog);
router.post('/parse-transaction', validate(parseTransactionAiSchema), parseTransaction);
router.post('/ask-catalog', validate(askCatalogAiSchema), askCatalog);
router.post('/analyze-sentiment', validate(analyzeSentimentAiSchema), analyzeSentiment);
router.get('/logs', getAiLogs);
router.get('/logs/:id', getAiLogById);

export default router;