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
import {
  createProductSchema,
  updateProductSchema,
  restockProductSchema,
} from '../../src/validations/product.validation.js';
import {
  getProducts,
  getProductById,
  getProductStockLogs,
  createProduct,
  updateProduct,
  restockProduct,
} from '../../src/controllers/product.controller.js';

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.get('/products', getProducts);
  app.get('/products/:id', getProductById);
  app.get('/products/:id/stock-logs', getProductStockLogs);
  app.post('/products', validate(createProductSchema), createProduct);
  app.put('/products/:id', validate(updateProductSchema), updateProduct);
  app.patch('/products/:id/restock', validate(restockProductSchema), restockProduct);
  app.use((err, req, res, next) => {
    return res.status(err.statusCode || 500).json({
      status: 'error',
      error_code: err.errorCode || 'INTERNAL_SERVER_ERROR',
      message: err.message,
    });
  });
  return app;
};

describe('Unit Test: Product Controller', () => {
  const app = createTestApp();

  beforeEach(() => {
    vi.clearAllMocks();
    mockPoolConnect.mockResolvedValue({
      query: mockClientQuery,
      release: mockClientRelease,
    });
  });

  it('GET /products menerapkan filter search, category, dan low_stock', async () => {
    mockPoolQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', category: 'Lampu', stock: 3, min_stock: 5, is_low_stock: true }],
    });

    const res = await request(app).get('/products?search=Philip&category=Lampu&low_stock=true');

    expect(res.status).toBe(200);
    expect(res.body.data.total_items).toBe(1);
    expect(mockPoolQuery).toHaveBeenCalledWith(
      expect.stringContaining('stock <= min_stock'),
      ['%Philip%', 'Lampu']
    );
  });

  it('GET /products/:id menangani ID tidak valid (400), tidak ditemukan (404), dan ditemukan (200)', async () => {
    const badRes = await request(app).get('/products/abc');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error_code).toBe('INVALID_PRODUCT_ID');

    mockPoolQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const notFoundRes = await request(app).get('/products/999');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error_code).toBe('PRODUCT_NOT_FOUND');

    mockPoolQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W' }],
    });
    const okRes = await request(app).get('/products/1');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.sku).toBe('P0001');
  });

  it('POST /products menambahkan produk baru (201) dan menolak duplikat SKU (409)', async () => {
    const payload = {
      sku: 'P0001',
      name: 'Philip LED 3W',
      category: 'Lampu',
      unit: 'pcs',
      buy_price: 25000,
      sell_price: 32500,
      stock: 15,
      min_stock: 5,
    };

    mockPoolQuery.mockResolvedValueOnce({
      rows: [{ id: 1, ...payload, is_low_stock: false }],
    });

    const createdRes = await request(app).post('/products').send(payload);
    expect(createdRes.status).toBe(201);
    expect(createdRes.body.data.id).toBe(1);

    mockPoolQuery.mockRejectedValueOnce(Object.assign(new Error('duplicate key'), { code: '23505' }));
    const dupRes = await request(app).post('/products').send(payload);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error_code).toBe('DUPLICATE_SKU');
  });

  it('PUT /products/:id memperbarui data produk (200) dan mengembalikan 404 jika tidak ditemukan', async () => {
    mockPoolQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', sell_price: 35000 }],
    });

    const okRes = await request(app).put('/products/1').send({ sell_price: 35000 });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.sell_price).toBe(35000);

    mockPoolQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const notFoundRes = await request(app).put('/products/999').send({ sell_price: 35000 });
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error_code).toBe('PRODUCT_NOT_FOUND');
  });

  it('PATCH /products/:id/restock menjalankan transaksi ACID (BEGIN -> FOR UPDATE -> COMMIT) dan mencatat log', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', stock: 5 }] }) // FOR UPDATE
      .mockResolvedValueOnce({ rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', stock: 15, min_stock: 5, is_low_stock: false }] }) // UPDATE
      .mockResolvedValueOnce({}) // INSERT inventory_logs
      .mockResolvedValueOnce({}); // COMMIT

    const res = await request(app)
      .patch('/products/1/restock')
      .send({ quantity_added: 10, notes: 'Restok supplier' });

    expect(res.status).toBe(200);
    expect(res.body.data.restock_summary).toMatchObject({
      previous_stock: 5,
      quantity_added: 10,
      new_stock: 15,
    });
    expect(mockClientQuery).toHaveBeenCalledWith('BEGIN');
    expect(mockClientQuery).toHaveBeenCalledWith('COMMIT');
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it('PATCH /products/:id/restock melakukan ROLLBACK dan melepaskan client jika produk tidak ditemukan', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // FOR UPDATE kosong
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .patch('/products/999/restock')
      .send({ quantity_added: 10 });

    expect(res.status).toBe(404);
    expect(res.body.error_code).toBe('PRODUCT_NOT_FOUND');
    expect(mockClientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
  });

  it('GET /products/:id/stock-logs mengembalikan detail produk beserta riwayat mutasinya', async () => {
    mockPoolQuery
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1, sku: 'P0001', name: 'Philip LED 3W', stock: 15, min_stock: 5 }] })
      .mockResolvedValueOnce({
        rows: [
          { id: 10, change_type: 'restock', quantity_change: 10, previous_stock: 5, new_stock: 15, notes: 'Restok' },
        ],
      });

    const res = await request(app).get('/products/1/stock-logs');
    expect(res.status).toBe(200);
    expect(res.body.data.product.sku).toBe('P0001');
    expect(res.body.data.logs).toHaveLength(1);
  });
});