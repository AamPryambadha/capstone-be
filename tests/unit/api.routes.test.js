import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const {
  mockPoolQuery,
  mockTestDb,
  mockCheckAiHealth,
  mockFetchAiCatalog,
  mockParseTxAi,
  mockAskCatalogAi,
  mockAnalyzeSentimentAi,
  mockCheckDsHealth,
} = vi.hoisted(() => ({
  mockPoolQuery: vi.fn(),
  mockTestDb: vi.fn(),
  mockCheckAiHealth: vi.fn(),
  mockFetchAiCatalog: vi.fn(),
  mockParseTxAi: vi.fn(),
  mockAskCatalogAi: vi.fn(),
  mockAnalyzeSentimentAi: vi.fn(),
  mockCheckDsHealth: vi.fn(),
}));

vi.mock('../../src/config/database.js', () => ({
  default: { query: mockPoolQuery },
  testDatabaseConnection: mockTestDb,
}));

vi.mock('../../src/services/ai.service.js', () => ({
  checkAiServiceHealth: mockCheckAiHealth,
  fetchAiCatalog: mockFetchAiCatalog,
  parseTransactionWithAi: mockParseTxAi,
  askCatalogWithAi: mockAskCatalogAi,
  analyzeSentimentWithAi: mockAnalyzeSentimentAi,
}));

vi.mock('../../src/services/ds.service.js', () => ({
  checkDsServiceHealth: mockCheckDsHealth,
}));

import apiRouter from '../../src/routes/index.js';

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', apiRouter);
  app.use((err, req, res, next) => {
    const statusCode = err.statusCode || 500;
    return res.status(statusCode).json({
      status: 'error',
      error_code: err.errorCode || 'INTERNAL_SERVER_ERROR',
      message: err.message || 'Terjadi kesalahan server.',
      details: err.details || null,
    });
  });
  return app;
};

describe('Unit Test: API Routes & Controllers (/api/v1)', () => {
  const app = createTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/v1/health mengembalikan 200 saat DB terhubung dan 503 saat DB gagal', async () => {
    mockTestDb.mockResolvedValueOnce('2026-12-13T00:00:00Z');
    const okRes = await request(app).get('/api/v1/health');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.database).toBe('connected');

    mockTestDb.mockRejectedValueOnce(new Error('DB down'));
    const failRes = await request(app).get('/api/v1/health');
    expect(failRes.status).toBe(503);
    expect(failRes.body.error_code).toBe('DATABASE_CONNECTION_ERROR');
  });

  it('GET /api/v1/health/integrations menggabungkan status DB, AI, dan DS', async () => {
    mockTestDb.mockResolvedValueOnce('2026-12-13T00:00:00Z');
    mockCheckAiHealth.mockResolvedValueOnce({ connected: true, latency_ms: 12 });
    mockCheckDsHealth.mockResolvedValueOnce({ connected: true, latency_ms: 300 });

    const res = await request(app).get('/api/v1/health/integrations');
    expect(res.status).toBe(200);
    expect(res.body.data.database.connected).toBe(true);
    expect(res.body.data.ai_service.connected).toBe(true);
    expect(res.body.data.ds_dashboard.connected).toBe(true);
  });

  it('POST /api/v1/ai/parse-transaction menolak payload kosong (400) dan menerima payload valid (200)', async () => {
    const badRes = await request(app).post('/api/v1/ai/parse-transaction').send({ raw_text: '' });
    expect(badRes.status).toBe(400);
    expect(mockParseTxAi).not.toHaveBeenCalled();

    mockParseTxAi.mockResolvedValueOnce({
      status: 'parsed',
      message: 'Berhasil mengekstrak draf transaksi.',
      data: { payment_method: 'qris', total_amount: 65000, items: [] },
      meta: { log_id: 10 },
    });

    const okRes = await request(app)
      .post('/api/v1/ai/parse-transaction')
      .send({ raw_text: 'jual 2 Philip LED 3W bayar QRIS' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.status).toBe('parsed');
    expect(okRes.body.data.meta.log_id).toBe(10);
  });

  it('GET /api/v1/ai/logs mengembalikan daftar log terfilter dan paginasi', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ total: 2 }] })
      .mockResolvedValueOnce({
        rows: [
          { id: 2, endpoint: '/api/v1/ai/parse-transaction', ai_status: 'out_of_scope' },
          { id: 1, endpoint: '/api/v1/ai/parse-transaction', ai_status: 'out_of_scope' },
        ],
      });

    const res = await request(app).get('/api/v1/ai/logs?status=out_of_scope&limit=5&offset=0');
    expect(res.status).toBe(200);
    expect(res.body.data.total_records).toBe(2);
    expect(res.body.data.logs).toHaveLength(2);
  });

  it('GET /api/v1/ai/logs/:id menangani ID tidak valid (400), tidak ditemukan (404), dan ditemukan (200)', async () => {
    const invalidRes = await request(app).get('/api/v1/ai/logs/abc');
    expect(invalidRes.status).toBe(400);

    mockPoolQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const notFoundRes = await request(app).get('/api/v1/ai/logs/999');
    expect(notFoundRes.status).toBe(404);

    mockPoolQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 21, ai_status: 'parsed', response_payload: { status: 'parsed' } }],
    });
    const okRes = await request(app).get('/api/v1/ai/logs/21');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.id).toBe(21);
  });

  it('GET /api/v1/dashboard/ds-embed mengembalikan 200 saat aktif dan 503 saat down', async () => {
    mockCheckDsHealth.mockResolvedValueOnce({
      connected: true,
      embed_url: 'https://bina-harja.streamlit.app/?embed=true',
    });

    const okRes = await request(app).get('/api/v1/dashboard/ds-embed');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.integration_mode).toBe('iframe_embed');

    mockCheckDsHealth.mockResolvedValueOnce({
      connected: false,
      error: 'timeout',
    });

    const failRes = await request(app).get('/api/v1/dashboard/ds-embed');
    expect(failRes.status).toBe(503);
    expect(failRes.body.error_code).toBe('DS_SERVICE_UNAVAILABLE');
  });
});