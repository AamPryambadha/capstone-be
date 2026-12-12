import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockPoolQuery, mockPoolConnect, mockClientQuery, mockClientRelease } = vi.hoisted(() => ({
  mockPoolQuery: vi.fn(),
  mockPoolConnect: vi.fn(),
  mockClientQuery: vi.fn(),
  mockClientRelease: vi.fn(),
}));

vi.mock('../../src/config/database.js', () => ({
  default: {
    query: mockPoolQuery,
    connect: mockPoolConnect,
  },
}));

import { validate } from '../../src/middlewares/validate.js';
import { createTransactionSchema } from '../../src/validations/transaction.validation.js';
import {
  createTransaction,
  getTransactions,
  getTransactionById,
} from '../../src/controllers/transaction.controller.js';

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.post('/transactions', validate(createTransactionSchema), createTransaction);
  app.get('/transactions', getTransactions);
  app.get('/transactions/:id', getTransactionById);
  app.use((err, req, res, next) => {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      error_code: err.errorCode || 'INTERNAL_SERVER_ERROR',
      message: err.message,
    });
  });
  return app;
};

describe('Unit Test: Transaction Controller (ACID Checkout & History)', () => {
  const app = createTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
    mockPoolConnect.mockResolvedValue({
      query: mockClientQuery,
      release: mockClientRelease,
    });
  });

  it('POST /transactions (QRIS) menggabungkan product_id duplikat, mengunci ID terurut, memotong stok, dan COMMIT (201)', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        // SELECT ... FOR UPDATE (urutan ID ascending: [1, 2])
        rows: [
          { id: 1, sku: 'P0001', name: 'Philip LED 3W', unit: 'pcs', buy_price: 25000, sell_price: 32500, stock: 10 },
          { id: 2, sku: 'P0002', name: 'Broco Plafon', unit: 'pcs', buy_price: 10000, sell_price: 15000, stock: 20 },
        ],
      })
      .mockResolvedValueOnce({
        // INSERT INTO transactions (total = 2*32500 + 3*15000 = 110000)
        rows: [
          {
            id: 100,
            invoice_number: 'INV-20261213-12345',
            total_amount: 110000,
            payment_method: 'qris',
            amount_paid: 110000,
            change_amount: 0,
            input_source: 'ai_text',
            notes: null,
          },
        ],
      })
      // Item 1 (product_id: 1, qty: 2 -> sisa stok 8)
      .mockResolvedValueOnce({
        rows: [{ id: 1, product_id: 1, product_name: 'Philip LED 3W', unit_price: 32500, quantity: 2, subtotal: 65000 }],
      })
      .mockResolvedValueOnce({}) // UPDATE products
      .mockResolvedValueOnce({}) // INSERT inventory_logs
      // Item 2 (product_id: 2, qty: 1 + 2 = 3 -> sisa stok 17)
      .mockResolvedValueOnce({
        rows: [{ id: 2, product_id: 2, product_name: 'Broco Plafon', unit_price: 15000, quantity: 3, subtotal: 45000 }],
      })
      .mockResolvedValueOnce({}) // UPDATE products
      .mockResolvedValueOnce({}) // INSERT inventory_logs
      .mockResolvedValueOnce({}); // COMMIT

    const res = await request(app)
      .post('/transactions')
      .send({
        payment_method: 'qris',
        input_source: 'ai_text',
        items: [
          { product_id: 2, quantity: 1 },
          { product_id: 1, quantity: 2 },
          { product_id: 2, quantity: 2 }, // Duplikat ID 2 -> harus tergabung jadi qty 3
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.total_amount).toBe(110000);
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.items[0].remaining_stock).toBe(8);
    expect(res.body.data.items[1].remaining_stock).toBe(17);
    expect(mockClientQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('FOR UPDATE'),
      [[1, 2]]
    );
    expect(mockClientQuery).toHaveBeenCalledWith('COMMIT');
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it('POST /transactions (Cash) menghitung kembalian (change_amount) dengan benar', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', unit: 'pcs', buy_price: 25000, sell_price: 32500, stock: 10 }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 101,
            invoice_number: 'INV-20261213-12346',
            total_amount: 65000,
            payment_method: 'cash',
            amount_paid: 100000,
            change_amount: 35000,
            input_source: 'manual',
            notes: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 3, product_id: 1, product_name: 'Philip LED 3W', unit_price: 32500, quantity: 2, subtotal: 65000 }],
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({}); // COMMIT

    const res = await request(app)
      .post('/transactions')
      .send({
        payment_method: 'cash',
        input_source: 'manual',
        amount_paid: 100000,
        items: [{ product_id: 1, quantity: 2 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.change_amount).toBe(35000);
    expect(mockClientQuery).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO transactions'),
      [expect.stringMatching(/^INV-/), 65000, 'cash', 100000, 35000, 'manual', null]
    );
  });

  it('POST /transactions melakukan ROLLBACK dan mengembalikan 404 jika produk tidak terdaftar', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // Tidak ada produk ditemukan
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/transactions')
      .send({
        payment_method: 'qris',
        items: [{ product_id: 999, quantity: 1 }],
      });

    expect(res.status).toBe(404);
    expect(res.body.error_code).toBe('PRODUCT_NOT_FOUND');
    expect(mockClientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it('POST /transactions melakukan ROLLBACK dan mengembalikan 400 INSUFFICIENT_STOCK saat stok tidak cukup', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', unit: 'pcs', buy_price: 25000, sell_price: 32500, stock: 4 }],
      })
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/transactions')
      .send({
        payment_method: 'qris',
        items: [
          { product_id: 1, quantity: 3 },
          { product_id: 1, quantity: 2 }, // Gabungan = 5 > stok 4
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.error_code).toBe('INSUFFICIENT_STOCK');
    expect(res.body.details[0]).toMatchObject({
      product_id: 1,
      requested_quantity: 5,
      available_stock: 4,
    });
    expect(mockClientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it('POST /transactions (Cash) melakukan ROLLBACK dan mengembalikan 400 INSUFFICIENT_PAYMENT jika bayar kurang', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', unit: 'pcs', buy_price: 25000, sell_price: 32500, stock: 10 }],
      })
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/transactions')
      .send({
        payment_method: 'cash',
        amount_paid: 50000, // Total = 65000, kurang 15000
        items: [{ product_id: 1, quantity: 2 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error_code).toBe('INSUFFICIENT_PAYMENT');
    expect(res.body.details[0].shortfall).toBe(15000);
    expect(mockClientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it('GET /transactions mengembalikan daftar transaksi terfilter dan paginasi', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({ rows: [{ total: 1 }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 100,
            invoice_number: 'INV-20261213-12345',
            total_amount: 110000,
            payment_method: 'qris',
            item_count: 2,
            total_quantity: 5,
          },
        ],
      });

    const res = await request(app).get(
      '/transactions?start_date=2026-12-01&end_date=2026-12-31&payment_method=qris&limit=10&offset=0'
    );

    expect(res.status).toBe(200);
    expect(res.body.data.total_records).toBe(1);
    expect(res.body.data.transactions).toHaveLength(1);
  });

  it('GET /transactions/:id menangani ID tidak valid (400), tidak ditemukan (404), dan ditemukan (200)', async () => {
    const badRes = await request(app).get('/transactions/xyz');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error_code).toBe('INVALID_TRANSACTION_ID');

    mockPoolQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const notFoundRes = await request(app).get('/transactions/999');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error_code).toBe('TRANSACTION_NOT_FOUND');

    mockPoolQuery
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 100, invoice_number: 'INV-20261213-12345', total_amount: 65000 }] })
      .mockResolvedValueOnce({
        rows: [{ id: 1, product_id: 1, sku: 'P0001', product_name: 'Philip LED 3W', unit_price: 32500, quantity: 2, subtotal: 65000 }],
      });
    const okRes = await request(app).get('/transactions/100');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.items).toHaveLength(1);
  });
});