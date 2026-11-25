import { sendError } from '../utils/response.js';

export const notFoundHandler = (req, res) => {
  return sendError(res, {
    statusCode: 404,
    errorCode: 'RESOURCE_NOT_FOUND',
    message: `Endpoint ${req.originalUrl} tidak ditemukan.`,
  });
};

export const globalErrorHandler = (err, req, res, next) => {
  console.error('[ERROR]:', err);
  const statusCode = err.statusCode || 500;
  const errorCode = err.errorCode || 'INTERNAL_SERVER_ERROR';

  return sendError(res, {
    statusCode,
    errorCode,
    message: err.message || 'Terjadi kesalahan tak terduga pada server.',
    details: err.details || [],
    fallbackAction: err.fallbackAction || null,
  });
};