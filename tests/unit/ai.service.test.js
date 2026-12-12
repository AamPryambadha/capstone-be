import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockAxiosGet, mockAxiosPost, mockPoolQuery } = vi.hoisted(() => ({
  mockAxiosGet: vi.fn(),
  mockAxiosPost: vi.fn(),
  mockPoolQuery: vi.fn(),
}));

vi.mock('axios', () => ({
  default: {
    create: vi.fn(() => ({
      get: mockAxiosGet,
      post: mockAxiosPost,
    })),
  },
}));

vi.mock('../../src/config/database.js', () => ({
  default: {
    query: mockPoolQuery,
  },
}));

import {
  checkAiServiceHealth,
  parseTransactionWithAi,
  askCatalogWithAi,
  analyzeSentimentWithAi,
} from '../../src/services/ai.service.js';

describe('Unit Test: AI Service (Networking, Enriching & Logging)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('checkAiServiceHealth mengembalikan connected=true saat AI Service merespons OK', async () => {
    mockAxiosGet.mockResolvedValueOnce({
      data: { status: 'ok', service: 'bina-harja-ai-service', catalog_items_loaded: 20 },
    });

    const result = await checkAiServiceHealth();
    expect(result.connected).toBe(true);
    expect(result.upstream.catalog_items_loaded).toBe(20);
  });

  it('parseTransactionWithAi menormalisasi pembayaran, menyinkronkan stok DB, dan menyimpan log_id', async () => {
    mockAxiosPost.mockResolvedValueOnce({
      data: {
        status: 'parsed',
        is_complete: true,
        needs_confirmation: true,
        message: 'Berhasil mengekstrak draf transaksi.',
        data: {
          transaction_type: 'sale',
          payment_method: 'QRIS',
          items: [
            {
              raw_item_text: '2 philip led 3w',
              product_id: 1,
              sku: 'P0001',
              canonical_product_name: 'Philip LED 3W',
              category: 'Lampu',
              quantity: 2,
              unit_price: 32500,
              subtotal: 65000,
              confidence: 0.92,
              needs_review: false,
              warning_message: null,
            },
          ],
          total_amount: 65000,
        },
        missing_fields: [],
        fallback_to_manual: false,
      },
    });

    // Query #1: cek stok produk di DB lokal berdasarkan SKU
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        { id: 99, sku: 'P0001', name: 'Philip LED 3W', unit: 'pcs', sell_price: 33000, stock: 10, min_stock: 5 },
      ],
    });
    // Query #2: INSERT ke ai_extraction_logs RETURNING id
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 42 }] });

    const result = await parseTransactionWithAi({ raw_text: 'jual 2 Philip LED 3W bayar QRIS' });

    expect(result.data.payment_method).toBe('qris');
    expect(result.data.items[0].product_id).toBe(99); // Tersinkron dengan ID DB lokal
    expect(result.data.items[0].is_registered_in_db).toBe(true);
    expect(result.data.items[0].stock_sufficient).toBe(true);
    expect(result.data.total_amount).toBe(66000); // Dihitung ulang dari harga DB (2 * 33000)
    expect(result.meta.log_id).toBe(42);
  });

  it('parseTransactionWithAi memberi peringatan jika stok DB tidak mencukupi', async () => {
    mockAxiosPost.mockResolvedValueOnce({
      data: {
        status: 'parsed',
        is_complete: true,
        needs_confirmation: true,
        message: 'OK',
        data: {
          transaction_type: 'sale',
          payment_method: 'Tunai',
          items: [
            {
              raw_item_text: '10 broco plafon',
              product_id: 19,
              sku: 'P0019',
              canonical_product_name: 'Broco Plafon',
              category: 'Fitting Lampu',
              quantity: 10,
              unit_price: 15000,
              subtotal: 150000,
              confidence: 0.9,
              needs_review: false,
              warning_message: null,
            },
          ],
          total_amount: 150000,
        },
        missing_fields: [],
        fallback_to_manual: false,
      },
    });

    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        { id: 19, sku: 'P0019', name: 'Broco Plafon', unit: 'pcs', sell_price: 15000, stock: 3, min_stock: 5 },
      ],
    });
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 43 }] });

    const result = await parseTransactionWithAi({ raw_text: 'jual 10 Broco Plafon tunai' });

    expect(result.data.payment_method).toBe('cash');
    expect(result.data.items[0].stock_sufficient).toBe(false);
    expect(result.data.items[0].warning_message).toContain('tidak mencukupi');
  });

  it('melempar AppError 503 (fallback_to_manual) dan tetap mencatat log error jika server AI down', async () => {
    mockAxiosPost.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:8000'));
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 44 }] });

    await expect(
      parseTransactionWithAi({ raw_text: 'jual 1 Philip LED 3W' })
    ).rejects.toMatchObject({
      statusCode: 503,
      errorCode: 'AI_SERVICE_UNAVAILABLE',
    });

    expect(mockPoolQuery).toHaveBeenCalledTimes(1);
  });

  it('askCatalogWithAi dan analyzeSentimentWithAi menyimpan log serta mengembalikan meta.log_id', async () => {
    mockAxiosPost.mockResolvedValueOnce({
      data: { status: 'answered', answer: 'Tersedia Philip LED 3W.', matched_products: [], fallback_to_manual: false },
    });
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 45 }] });

    const qa = await askCatalogWithAi({ question: 'Ada lampu LED?' });
    expect(qa.status).toBe('answered');
    expect(qa.meta.log_id).toBe(45);

    mockAxiosPost.mockResolvedValueOnce({
      data: { status: 'analyzed', review_text: 'Bagus', sentiment: 'positif', confidence: 0.91 },
    });
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ id: 46 }] });

    const sent = await analyzeSentimentWithAi({ review_text: 'Bagus' });
    expect(sent.sentiment).toBe('positif');
    expect(sent.meta.log_id).toBe(46);
  });
});