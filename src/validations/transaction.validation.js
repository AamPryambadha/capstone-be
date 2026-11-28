import Joi from 'joi';

const transactionItemSchema = Joi.object({
  product_id: Joi.number().integer().positive().required().messages({
    'number.base': 'product_id harus berupa angka.',
    'number.positive': 'product_id harus bilangan bulat positif.',
    'any.required': 'product_id pada setiap item wajib diisi.',
  }),
  quantity: Joi.number().integer().min(1).required().messages({
    'number.base': 'quantity harus berupa angka.',
    'number.integer': 'quantity harus berupa bilangan bulat.',
    'number.min': 'quantity minimal 1.',
    'any.required': 'quantity pada setiap item wajib diisi.',
  }),
});

export const createTransactionSchema = Joi.object({
  payment_method: Joi.string().valid('cash', 'qris', 'transfer').required().messages({
    'any.only': 'Metode pembayaran harus salah satu dari: cash, qris, atau transfer.',
    'any.required': 'Metode pembayaran wajib diisi.',
  }),
  input_source: Joi.string().valid('manual', 'ai_text').default('manual').messages({
    'any.only': 'input_source harus bernilai manual atau ai_text.',
  }),
  amount_paid: Joi.number().integer().min(0).when('payment_method', {
    is: 'cash',
    then: Joi.required(),
    otherwise: Joi.optional(),
  }).messages({
    'number.base': 'Nominal bayar harus berupa angka.',
    'number.integer': 'Nominal bayar harus berupa bilangan bulat (Rupiah).',
    'number.min': 'Nominal bayar tidak boleh negatif.',
    'any.required': 'Nominal bayar (amount_paid) wajib diisi untuk pembayaran tunai (cash).',
  }),
  notes: Joi.string().trim().max(255).allow('', null).optional(),
  items: Joi.array().items(transactionItemSchema).min(1).required().messages({
    'array.base': 'items harus berupa array.',
    'array.min': 'Transaksi harus memiliki minimal 1 item produk.',
    'any.required': 'Daftar items wajib diisi.',
  }),
});