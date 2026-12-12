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

const parsePositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

// GET /api/v1/ai/logs?endpoint=&status=&fallback=true|false&limit=20&offset=0
export const getAiLogs = async (req, res, next) => {
  try {
    const { endpoint, status, fallback } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

    const conditions = [];
    const params = [];

    if (endpoint && endpoint.trim()) {
      params.push(endpoint.trim());
      conditions.push(`endpoint = $${params.length}`);
    }

    if (status && status.trim()) {
      params.push(status.trim());
      conditions.push(`ai_status = $${params.length}`);
    }

    if (fallback === 'true' || fallback === 'false') {
      params.push(fallback === 'true');
      conditions.push(`fallback_to_manual = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM ai_extraction_logs ${whereClause}`,
      params
    );

    const dataParams = [...params, limit, offset];
    const result = await pool.query(
      `SELECT id, endpoint, raw_input, ai_status, fallback_to_manual,
              response_time_ms, error_message, created_at
       FROM ai_extraction_logs
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    return sendSuccess(res, {
      message: 'Riwayat log komunikasi AI berhasil diambil.',
      data: {
        total_records: countResult.rows[0].total,
        limit,
        offset,
        logs: result.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/v1/ai/logs/:id
export const getAiLogById = async (req, res, next) => {
  try {
    const logId = parsePositiveInt(req.params.id);
    if (!logId) {
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INVALID_LOG_ID',
        message: 'ID log AI harus berupa bilangan bulat positif.',
      });
    }

    const result = await pool.query(
      `SELECT id, endpoint, raw_input, ai_status, fallback_to_manual,
              response_time_ms, response_payload, error_message, created_at
       FROM ai_extraction_logs
       WHERE id = $1`,
      [logId]
    );

    if (result.rowCount === 0) {
      return sendError(res, {
        statusCode: 404,
        errorCode: 'AI_LOG_NOT_FOUND',
        message: `Riwayat log AI dengan ID ${logId} tidak ditemukan.`,
      });
    }

    return sendSuccess(res, {
      message: 'Detail riwayat interaksi AI berhasil diambil.',
      data: result.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};