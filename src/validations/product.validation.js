import Joi from 'joi';

export const createProductSchema = Joi.object({
  sku: Joi.string().trim().uppercase().min(3).max(50).required().messages({
    'string.empty': 'SKU produk wajib diisi.',
    'string.min': 'SKU minimal 3 karakter.',
    'any.required': 'SKU produk wajib diisi.',
  }),
  name: Joi.string().trim().min(2).max(150).required().messages({
    'string.empty': 'Nama produk wajib diisi.',
    'string.min': 'Nama produk minimal 2 karakter.',
    'any.required': 'Nama produk wajib diisi.',
  }),
  category: Joi.string().trim().min(2).max(50).required().messages({
    'string.empty': 'Kategori produk wajib diisi.',
    'any.required': 'Kategori produk wajib diisi.',
  }),
  unit: Joi.string().trim().max(20).default('pcs'),
  buy_price: Joi.number().integer().min(0).required().messages({
    'number.base': 'Harga beli harus berupa angka.',
    'number.integer': 'Harga beli harus berupa bilangan bulat (Rupiah).',
    'number.min': 'Harga beli tidak boleh negatif.',
    'any.required': 'Harga beli wajib diisi.',
  }),
  sell_price: Joi.number().integer().min(1).required().messages({
    'number.base': 'Harga jual harus berupa angka.',
    'number.integer': 'Harga jual harus berupa bilangan bulat (Rupiah).',
    'number.min': 'Harga jual minimal Rp 1.',
    'any.required': 'Harga jual wajib diisi.',
  }),
  stock: Joi.number().integer().min(0).required().messages({
    'number.base': 'Stok awal harus berupa angka.',
    'number.integer': 'Stok awal harus berupa bilangan bulat.',
    'number.min': 'Stok tidak boleh negatif.',
    'any.required': 'Stok awal wajib diisi.',
  }),
  min_stock: Joi.number().integer().min(0).default(5).messages({
    'number.integer': 'Stok minimum harus berupa bilangan bulat.',
    'number.min': 'Stok minimum tidak boleh negatif.',
  }),
});

export const updateProductSchema = Joi.object({
  sku: Joi.string().trim().uppercase().min(3).max(50),
  name: Joi.string().trim().min(2).max(150),
  category: Joi.string().trim().min(2).max(50),
  unit: Joi.string().trim().max(20),
  buy_price: Joi.number().integer().min(0),
  sell_price: Joi.number().integer().min(1),
  stock: Joi.number().integer().min(0),
  min_stock: Joi.number().integer().min(0),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field produk harus dikirim untuk pembaruan.',
  });

export const restockProductSchema = Joi.object({
  quantity_added: Joi.number().integer().min(1).required().messages({
    'number.base': 'Jumlah restok harus berupa angka.',
    'number.integer': 'Jumlah restok harus berupa bilangan bulat.',
    'number.min': 'Jumlah restok minimal 1.',
    'any.required': 'Field quantity_added wajib diisi.',
  }),
  notes: Joi.string().trim().max(255).allow('', null).optional(),
});