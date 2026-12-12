import { describe, it, expect } from 'vitest';
import {
  createProductSchema,
  updateProductSchema,
  restockProductSchema,
} from '../../src/validations/product.validation.js';
import { createTransactionSchema } from '../../src/validations/transaction.validation.js';

describe('Unit Test: Validasi Joi (Produk & Transaksi POS)', () => {
  it('createProductSchema menerima payload valid, menormalisasi SKU ke uppercase, dan menerapkan default', () => {
    const { error, value } = createProductSchema.validate({
      sku: ' p0001 ',
      name: 'Philip LED 3W',
      category: 'Lampu',
      buy_price: 25000,
      sell_price: 32500,
      stock: 10,
    });

    expect(error).toBeUndefined();
    expect(value.sku).toBe('P0001');
    expect(value.unit).toBe('pcs');
    expect(value.min_stock).toBe(5);
  });

  it('createProductSchema menolak SKU terlalu pendek, harga jual 0, atau stok negatif', () => {
    const badSku = createProductSchema.validate({
      sku: 'P1',
      name: 'Lampu',
      category: 'Lampu',
      buy_price: 1000,
      sell_price: 2000,
      stock: 5,
    });
    const badPrice = createProductSchema.validate({
      sku: 'P0001',
      name: 'Lampu',
      category: 'Lampu',
      buy_price: 1000,
      sell_price: 0,
      stock: 5,
    });
    const badStock = createProductSchema.validate({
      sku: 'P0001',
      name: 'Lampu',
      category: 'Lampu',
      buy_price: 1000,
      sell_price: 2000,
      stock: -1,
    });

    expect(badSku.error).toBeDefined();
    expect(badPrice.error).toBeDefined();
    expect(badStock.error).toBeDefined();
  });

  it('updateProductSchema menolak objek kosong dan menerima pembaruan parsial', () => {
    const emptyRes = updateProductSchema.validate({});
    const validRes = updateProductSchema.validate({ sell_price: 35000 });

    expect(emptyRes.error).toBeDefined();
    expect(validRes.error).toBeUndefined();
  });

  it('restockProductSchema menolak quantity_added kurang dari 1', () => {
    const invalidRes = restockProductSchema.validate({ quantity_added: 0 });
    const validRes = restockProductSchema.validate({
      quantity_added: 12,
      notes: 'Restok supplier mingguan',
    });

    expect(invalidRes.error).toBeDefined();
    expect(validRes.error).toBeUndefined();
  });

  it('createTransactionSchema mewajibkan amount_paid untuk cash, namun opsional untuk qris/transfer', () => {
    const cashMissingPaid = createTransactionSchema.validate({
      payment_method: 'cash',
      items: [{ product_id: 1, quantity: 2 }],
    });
    const qrisWithoutPaid = createTransactionSchema.validate({
      payment_method: 'qris',
      items: [{ product_id: 1, quantity: 2 }],
    });

    expect(cashMissingPaid.error).toBeDefined();
    expect(qrisWithoutPaid.error).toBeUndefined();
    expect(qrisWithoutPaid.value.input_source).toBe('manual');
  });

  it('createTransactionSchema menolak metode pembayaran tidak valid dan daftar items kosong', () => {
    const badMethod = createTransactionSchema.validate({
      payment_method: 'crypto',
      items: [{ product_id: 1, quantity: 1 }],
    });
    const emptyItems = createTransactionSchema.validate({
      payment_method: 'qris',
      items: [],
    });

    expect(badMethod.error).toBeDefined();
    expect(emptyItems.error).toBeDefined();
  });
});