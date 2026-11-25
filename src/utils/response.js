export const getWibTimestamp = () => {
  const now = new Date();
  const wibOffset = 7 * 60 * 60 * 1000;
  const wibDate = new Date(now.getTime() + wibOffset);
  return wibDate.toISOString().replace('Z', '+07:00');
};

export const sendSuccess = (res, { statusCode = 200, message = 'Berhasil', data = {} }) => {
  return res.status(statusCode).json({
    status: 'success',
    message,
    data,
    meta: {
      timestamp: getWibTimestamp(),
    },
  });
};

export const sendError = (
  res,
  {
    statusCode = 500,
    errorCode = 'INTERNAL_SERVER_ERROR',
    message = 'Terjadi kesalahan pada server.',
    details = [],
    fallbackAction = null,
  }
) => {
  return res.status(statusCode).json({
    status: 'error',
    error_code: errorCode,
    message,
    details,
    fallback_action: fallbackAction,
  });
};