import { sendError } from '../utils/response.js';

export const validate = (schema, source = 'body') => {
  return (req, res, next) => {
    const payload = req[source] ?? {};

    const { error, value } = schema.validate(payload, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const details = error.details.map((item) => ({
        field: item.path.join('.') || source,
        message: item.message.replace(/"/g, ''),
      }));

      return sendError(res, {
        statusCode: 400,
        errorCode: 'VALIDATION_ERROR',
        message: 'Data input tidak valid. Periksa kembali field yang dikirim.',
        details,
      });
    }

    if (source === 'body') {
      req.body = value;
    }

    return next();
  };
};