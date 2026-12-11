import { sendSuccess, sendError } from '../utils/response.js';
import { checkDsServiceHealth } from '../services/ds.service.js';

// GET /api/v1/dashboard/ds-embed
export const getDsEmbedConfig = async (req, res) => {
  const dsStatus = await checkDsServiceHealth();

  if (!dsStatus.connected) {
    return sendError(res, {
      statusCode: 503,
      errorCode: 'DS_SERVICE_UNAVAILABLE',
      message: 'Server dashboard Streamlit (Data Science) sedang tidak dapat dijangkau.',
      details: [dsStatus],
    });
  }

  return sendSuccess(res, {
    message: 'Koneksi ke dashboard Streamlit (Data Science) berhasil diverifikasi.',
    data: {
      integration_mode: 'iframe_embed',
      ...dsStatus,
    },
  });
};