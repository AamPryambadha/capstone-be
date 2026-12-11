import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.js';
import {
  checkAiServiceHealth,
  fetchAiCatalog,
  parseTransactionWithAi,
  askCatalogWithAi,
  analyzeSentimentWithAi,
} from '../services/ai.service.js';

// GET /api/v1/ai/health
export const getAiHealth = async (req, res) => {
  const status = await checkAiServiceHealth();

  if (!status.connected) {
    return sendError(res, {
      statusCode: 503,
      errorCode: 'AI_SERVICE_UNAVAILABLE',
      message: 'Backend gagal menjangkau server AI Service.',
      details: [status],
    });
  }

  return sendSuccess(res, {
    message: 'Koneksi Backend ke AI Service berjalan normal.',
    data: status,
  });
};

// GET /api/v1/ai/catalog
export const getAiCatalog = async (req, res, next) => {
  try {
    const catalog = await fetchAiCatalog();
    return sendSuccess(res, {
      message: 'Katalog kanonikal berhasil diambil dari AI Service.',
      data: catalog,
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/v1/ai/parse-transaction
export const parseTransaction = async (req, res, next) => {
  try {
    const result = await parseTransactionWithAi(req.body);
    return sendSuccess(res, {
      message: result.message || 'Ekstraksi transaksi AI selesai.',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/v1/ai/ask-catalog
export const askCatalog = async (req, res, next) => {
  try {
    const result = await askCatalogWithAi(req.body);
    return sendSuccess(res, {
      message: 'Permintaan asisten katalog AI berhasil diproses.',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/v1/ai/analyze-sentiment
export const analyzeSentiment = async (req, res, next) => {
  try {
    const result = await analyzeSentimentWithAi(req.body);
    return sendSuccess(res, {
      message: 'Analisis sentimen pelanggan berhasil diproses.',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/v1/ai/logs?limit=20
export const getAiLogs = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const result = await pool.query(
      `SELECT id, endpoint, raw_input, ai_status, fallback_to_manual,
              response_time_ms, error_message, created_at
       FROM ai_extraction_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );

    return sendSuccess(res, {
      message: 'Riwayat log komunikasi AI berhasil diambil.',
      data: {
        total_records: result.rowCount,
        logs: result.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};