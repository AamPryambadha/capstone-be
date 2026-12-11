import Joi from 'joi';

export const parseTransactionAiSchema = Joi.object({
  raw_text: Joi.string().trim().min(1).max(500).required().messages({
    'string.empty': 'Teks transaksi (raw_text) wajib diisi.',
    'any.required': 'Field raw_text wajib dikirim.',
  }),
  store_context: Joi.object({
    merchant_name: Joi.string().trim().max(100),
    allowed_payment_methods: Joi.array().items(Joi.string().trim()).min(1),
  }).optional(),
});

export const askCatalogAiSchema = Joi.object({
  question: Joi.string().trim().min(1).max(300).required().messages({
    'string.empty': 'Pertanyaan katalog wajib diisi.',
    'any.required': 'Field question wajib dikirim.',
  }),
});

export const analyzeSentimentAiSchema = Joi.object({
  review_text: Joi.string().trim().min(2).max(500).required().messages({
    'string.empty': 'Teks ulasan (review_text) wajib diisi.',
    'string.min': 'Teks ulasan minimal 2 karakter.',
    'any.required': 'Field review_text wajib dikirim.',
  }),
});