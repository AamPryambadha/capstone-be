import axios from 'axios';

const buildEmbedUrl = (rawUrl) => {
  const parsed = new URL(rawUrl);
  parsed.searchParams.set('embed', 'true');
  return parsed.toString();
};

const isLocalUrl = (rawUrl) => {
  try {
    const { hostname } = new URL(rawUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

export const checkDsServiceHealth = async () => {
  const rawBaseUrl = (process.env.DS_DASHBOARD_URL || '').trim().replace(/\/+$/, '');
  const timeoutMs = Number(process.env.DS_SERVICE_TIMEOUT_MS) || 15000;

  if (!rawBaseUrl) {
    return {
      connected: false,
      configured: false,
      dashboard_url: null,
      embed_url: null,
      latency_ms: 0,
      error: 'Variabel DS_DASHBOARD_URL belum diatur di file .env.',
    };
  }

  const embedUrl = buildEmbedUrl(rawBaseUrl);
  const targetUrl = isLocalUrl(rawBaseUrl) ? `${rawBaseUrl}/_stcore/health` : rawBaseUrl;
  const start = Date.now();

  try {
    const res = await axios.get(targetUrl, {
      timeout: timeoutMs,
      maxRedirects: 0,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      validateStatus: (status) => status >= 200 && status < 400,
    });

    const redirectLocation = res.headers?.location || null;
    const requiresAuth = Boolean(
      redirectLocation && /login|auth|signin|share\.streamlit\.io\/-\/auth/i.test(redirectLocation)
    );

    return {
      connected: true,
      configured: true,
      checked_endpoint: targetUrl,
      http_status: res.status,
      redirect_location: redirectLocation,
      requires_auth: requiresAuth,
      warning: requiresAuth
        ? 'Server Streamlit merespons dengan redirect autentikasi. Pastikan visibilitas app di Streamlit Cloud diset Public agar bisa tampil di iframe.'
        : null,
      dashboard_url: rawBaseUrl,
      embed_url: embedUrl,
      latency_ms: Date.now() - start,
    };
  } catch (error) {
    return {
      connected: false,
      configured: true,
      checked_endpoint: targetUrl,
      http_status: error.response?.status || null,
      dashboard_url: rawBaseUrl,
      embed_url: embedUrl,
      latency_ms: Date.now() - start,
      error: error.message,
    };
  }
};