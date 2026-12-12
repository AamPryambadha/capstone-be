import { describe, it, expect } from 'vitest';
import {
  parseTransactionAiSchema,
  askCatalogAiSchema,
  analyzeSentimentAiSchema,
} from '../../src/validations/ai.validation.js';

describe('Unit Test: Validasi Joi (AI Endpoints)', () => {
  it('menerima payload parse-transaction yang valid', () => {
    const { error, value } = parseTransactionAiSchema.validate({
      raw_text: 'jual 2 Philip LED 3W bayar QRIS',
      store_context: {
        merchant_name: 'Toko Listrik Bina Harja',
        allowed_payment_methods: ['Tunai', 'QRIS'],
      },
    });
    expect(error).toBeUndefined();
    expect(value.raw_text).toBe('jual 2 Philip LED 3W bayar QRIS');
  });

  it('menolak parse-transaction jika raw_text kosong atau tidak dikirim', () => {
    const resEmpty = parseTransactionAiSchema.validate({ raw_text: '   ' });
    const resMissing = parseTransactionAiSchema.validate({});
    expect(resEmpty.error).toBeDefined();
    expect(resMissing.error).toBeDefined();
  });

  it('menerima pertanyaan katalog valid dan menolak string kosong', () => {
    const valid = askCatalogAiSchema.validate({ question: 'Berapa harga lampu Philip?' });
    const invalid = askCatalogAiSchema.validate({ question: '' });
    expect(valid.error).toBeUndefined();
    expect(invalid.error).toBeDefined();
  });

  it('menolak ulasan sentimen kurang dari 2 karakter', () => {
    const valid = analyzeSentimentAiSchema.validate({ review_text: 'Pelayanan cepat!' });
    const tooShort = analyzeSentimentAiSchema.validate({ review_text: 'A' });
    expect(valid.error).toBeUndefined();
    expect(tooShort.error).toBeDefined();
  });
});