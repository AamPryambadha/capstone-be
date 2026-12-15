import axios from 'axios';
import pool from '../config/database.js';
import { AppError } from '../utils/AppError.js';

const AI_BASE_URL = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const AI_TIMEOUT_MS = Number(process.env.AI_SERVICE_TIMEOUT_MS) || 12000;

const aiClient = axios.create({
  baseURL: AI_BASE_URL,
  timeout: AI_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
    ...(process.env.AI_SERVICE_API_KEY ? { 'X-API-Key': process.env.AI_SERVICE_API_KEY } : {}),
  },
});

const normalizePaymentMethod = (method) => {
  if (!method) return null;
  const val = String(method).trim().toLowerCase();
  if (val === 'tunai' || val === 'cash') return 'cash';
  if (val === 'qris') return 'qris';
  if (val === 'transfer') return 'transfer';
  return null;
};

const extractSkuFromItem = (item) => {
  if (item?.sku && String(item.sku).trim()) {
    return String(item.sku).trim().toUpperCase();
  }
  const rawPid = item?.product_id;
  if (typeof rawPid === 'string' && /^P\d+$/i.test(rawPid.trim())) {
    return rawPid.trim().toUpperCase();
  }
  return null;
};

const saveAiLog = async ({
  endpoint,
  rawInput,
  aiStatus,
  fallbackToManual = false,
  responseTimeMs = 0,
  responsePayload = null,
  errorMessage = null,
}) => {
  try {
    const result = await pool.query(
      `INSERT INTO ai_extraction_logs
         (endpoint, raw_input, ai_status, fallback_to_manual, response_time_ms, response_payload, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        endpoint,
        rawInput,
        aiStatus,
        fallbackToManual,
        responseTimeMs,
        responsePayload ? JSON.stringify(responsePayload) : null,
        errorMessage,
      ]
    );
    return result.rows[0]?.id ?? null;
  } catch (logErr) {
    console.warn('[AI LOG WARN] Gagal menyimpan log AI ke database:', logErr.message);
    return null;
  }
};

const enrichItemsWithDatabaseStock = async (aiItems = []) => {
  if (!Array.isArray(aiItems) || aiItems.length === 0) return [];

  const skus = aiItems.map((item) => item.sku).filter(Boolean);
  if (skus.length === 0) return aiItems;

  const dbResult = await pool.query(
    `SELECT id, sku, name, unit, sell_price, stock, min_stock
     FROM products
     WHERE sku = ANY($1::text[])`,
    [skus]
  );

  const dbMap = new Map(dbResult.rows.map((row) => [row.sku, row]));

  return aiItems.map((item) => {
    const dbProduct = dbMap.get(item.sku);
    if (!dbProduct) {
      return {
        ...item,
        is_registered_in_db: false,
        available_stock: null,
        stock_sufficient: null,
        warning_message:
          item.warning_message ||
          `SKU ${item.sku} belum terdaftar di database inventaris lokal.`,
      };
    }

    const effectivePrice = dbProduct.sell_price;
    const quantity = item.quantity;
    const stockSufficient = quantity !== null ? dbProduct.stock >= quantity : null;

    return {
      ...item,
      product_id: dbProduct.id, // Sinkron dengan ID aktual di PostgreSQL untuk POST /transactions
      unit_price: effectivePrice,
      subtotal: quantity !== null ? effectivePrice * quantity : null,
      unit: dbProduct.unit,
      is_registered_in_db: true,
      available_stock: dbProduct.stock,
      stock_sufficient: stockSufficient,
      warning_message:
        stockSufficient === false
          ? `Stok '${dbProduct.name}' tidak mencukupi (tersedia: ${dbProduct.stock}, diminta: ${quantity}).`
          : item.warning_message,
    };
  });
};

const enrichCatalogMatchesWithDatabase = async (matchedProducts = []) => {
  if (!Array.isArray(matchedProducts) || matchedProducts.length === 0) return [];

  const skus = [...new Set(matchedProducts.map(extractSkuFromItem).filter(Boolean))];
  const dbMap = new Map();

  if (skus.length > 0) {
    const dbResult = await pool.query(
      `SELECT id, sku, name, category, unit, sell_price, stock, min_stock
       FROM products
       WHERE sku = ANY($1::text[])`,
      [skus]
    );
    for (const row of dbResult.rows) {
      dbMap.set(row.sku.toUpperCase(), row);
    }
  }

  return matchedProducts.map((item) => {
    const sku = extractSkuFromItem(item);
    const dbProduct = sku ? dbMap.get(sku) : null;
    const fallbackNumericId =
      typeof item?.product_id === 'number'
        ? item.product_id
        : sku
          ? parseInt(sku.replace(/\D/g, ''), 10) || null
          : null;

    const rawScore =
      item?.retrieval_score !== undefined ? item.retrieval_score : item?.score;

    return {
      product_id: dbProduct ? dbProduct.id : fallbackNumericId,
      sku: dbProduct?.sku || sku,
      canonical_name: dbProduct?.name || item?.canonical_name || item?.name || 'Produk',
      category: dbProduct?.category || item?.category || 'Umum',
      brand: item?.brand || '-',
      product_type: item?.product_type || null,
      unit: dbProduct?.unit || 'pcs',
      price: dbProduct ? dbProduct.sell_price : Number(item?.price ?? 0),
      available_stock: dbProduct ? dbProduct.stock : null,
      min_stock: dbProduct ? dbProduct.min_stock : null,
      is_registered_in_db: Boolean(dbProduct),
      retrieval_score: rawScore !== undefined && rawScore !== null ? Number(rawScore) : null,
    };
  });
};

const handleAiNetworkError = (error, endpointName) => {
  const status = error.response?.status;
  const detail = error.response?.data?.detail || error.message;

  if (status === 400 || status === 422) {
    throw new AppError(`Payload ditolak oleh AI Service (${endpointName}).`, {
      statusCode: 400,
      errorCode: 'AI_VALIDATION_ERROR',
      details: [{ fallback_to_manual: true, reason: detail }],
    });
  }

  throw new AppError(
    'Layanan AI sedang tidak dapat dijangkau. Silakan lanjutkan menggunakan input kasir manual.',
    {
      statusCode: 503,
      errorCode: 'AI_SERVICE_UNAVAILABLE',
      details: [
        {
          fallback_to_manual: true,
          target_url: `${AI_BASE_URL}${endpointName}`,
          upstream_status: status || null,
          reason: detail,
        },
      ],
    }
  );
};

// 1. Cek kesehatan server AI (GET /health)
export const checkAiServiceHealth = async () => {
  const start = Date.now();
  try {
    const response = await aiClient.get('/health');
    return {
      connected: true,
      url: `${AI_BASE_URL}/health`,
      latency_ms: Date.now() - start,
      upstream: response.data,
    };
  } catch (error) {
    return {
      connected: false,
      url: `${AI_BASE_URL}/health`,
      latency_ms: Date.now() - start,
      error: error.response?.data?.detail || error.message,
    };
  }
};

// 2. Ambil katalog kanonikal dari server AI (GET /api/v1/ai/catalog)
export const fetchAiCatalog = async () => {
  try {
    const response = await aiClient.get('/api/v1/ai/catalog');
    return response.data;
  } catch (error) {
    handleAiNetworkError(error, '/api/v1/ai/catalog');
  }
};

// 3. Ekstraksi teks transaksi (POST /api/v1/ai/parse-transaction)
export const parseTransactionWithAi = async ({ raw_text, store_context }) => {
  const endpoint = '/api/v1/ai/parse-transaction';
  const start = Date.now();

  try {
    const response = await aiClient.post(endpoint, {
      raw_text,
      store_context: store_context || {
        merchant_name: 'Toko Listrik Bina Harja',
        allowed_payment_methods: ['Tunai', 'QRIS'],
      },
    });

    const elapsed = Date.now() - start;
    const aiPayload = response.data;

    let enrichedData = aiPayload.data;
    if (aiPayload.data && Array.isArray(aiPayload.data.items)) {
      const enrichedItems = await enrichItemsWithDatabaseStock(aiPayload.data.items);
      const recalculatedTotal =
        aiPayload.is_complete && enrichedItems.every((i) => i.subtotal !== null)
          ? enrichedItems.reduce((sum, i) => sum + i.subtotal, 0)
          : aiPayload.data.total_amount;

      enrichedData = {
        ...aiPayload.data,
        payment_method_raw: aiPayload.data.payment_method,
        payment_method: normalizePaymentMethod(aiPayload.data.payment_method),
        items: enrichedItems,
        total_amount: recalculatedTotal,
      };
    }

    const finalResult = {
      ...aiPayload,
      data: enrichedData,
      meta: {
        response_time_ms: elapsed,
        upstream_service: 'bina-harja-ai-service',
      },
    };

    const logId = await saveAiLog({
      endpoint,
      rawInput: raw_text,
      aiStatus: aiPayload.status || 'unknown',
      fallbackToManual: Boolean(aiPayload.fallback_to_manual),
      responseTimeMs: elapsed,
      responsePayload: finalResult,
    });

    return {
      ...finalResult,
      meta: {
        ...finalResult.meta,
        log_id: logId,
      },
    };
  } catch (error) {
    const elapsed = Date.now() - start;
    await saveAiLog({
      endpoint,
      rawInput: raw_text,
      aiStatus: 'error',
      fallbackToManual: true,
      responseTimeMs: elapsed,
      errorMessage: error.response?.data?.detail || error.message,
    });
    handleAiNetworkError(error, endpoint);
  }
};

// 4. Tanya katalog produk (POST /api/v1/ai/ask-catalog)
export const askCatalogWithAi = async ({ question }) => {
  const endpoint = '/api/v1/ai/ask-catalog';
  const start = Date.now();

  try {
    const response = await aiClient.post(endpoint, { question });
    const elapsed = Date.now() - start;
    const aiPayload = response.data;

    const enrichedMatches = await enrichCatalogMatchesWithDatabase(
      aiPayload.matched_products
    );

    const finalResult = {
      ...aiPayload,
      matched_products: enrichedMatches,
      meta: {
        response_time_ms: elapsed,
        upstream_service: 'bina-harja-ai-service',
      },
    };

    const logId = await saveAiLog({
      endpoint,
      rawInput: question,
      aiStatus: aiPayload.status || 'answered',
      fallbackToManual: Boolean(aiPayload.fallback_to_manual),
      responseTimeMs: elapsed,
      responsePayload: finalResult,
    });

    return {
      ...finalResult,
      meta: {
        ...finalResult.meta,
        log_id: logId,
      },
    };
  } catch (error) {
    const elapsed = Date.now() - start;
    await saveAiLog({
      endpoint,
      rawInput: question,
      aiStatus: 'error',
      fallbackToManual: true,
      responseTimeMs: elapsed,
      errorMessage: error.response?.data?.detail || error.message,
    });
    handleAiNetworkError(error, endpoint);
  }
};

// 5. Analisis sentimen ulasan pelanggan (POST /api/v1/ai/analyze-sentiment)
export const analyzeSentimentWithAi = async ({ review_text }) => {
  const endpoint = '/api/v1/ai/analyze-sentiment';
  const start = Date.now();

  try {
    const response = await aiClient.post(endpoint, { review_text });
    const elapsed = Date.now() - start;

    const logId = await saveAiLog({
      endpoint,
      rawInput: review_text,
      aiStatus: response.data.status || 'analyzed',
      fallbackToManual: false,
      responseTimeMs: elapsed,
      responsePayload: response.data,
    });

    return {
      ...response.data,
      meta: {
        response_time_ms: elapsed,
        log_id: logId,
      },
    };
  } catch (error) {
    const elapsed = Date.now() - start;
    await saveAiLog({
      endpoint,
      rawInput: review_text,
      aiStatus: 'error',
      fallbackToManual: true,
      responseTimeMs: elapsed,
      errorMessage: error.response?.data?.detail || error.message,
    });
    handleAiNetworkError(error, endpoint);
  }
};