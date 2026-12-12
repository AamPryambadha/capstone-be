import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockAxiosGet } = vi.hoisted(() => ({
  mockAxiosGet: vi.fn(),
}));

vi.mock('axios', () => ({
  default: {
    get: mockAxiosGet,
  },
}));

import { checkDsServiceHealth } from '../../src/services/ds.service.js';

describe('Unit Test: DS Service (Streamlit Health & Embed)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('mengembalikan configured=false jika DS_DASHBOARD_URL belum diatur', async () => {
    delete process.env.DS_DASHBOARD_URL;
    const result = await checkDsServiceHealth();

    expect(result.connected).toBe(false);
    expect(result.configured).toBe(false);
    expect(mockAxiosGet).not.toHaveBeenCalled();
  });

  it('berhasil verifikasi URL Streamlit Cloud publik (HTTP 200) dengan parameter embed=true', async () => {
    process.env.DS_DASHBOARD_URL = 'https://bina-harja.streamlit.app/';
    mockAxiosGet.mockResolvedValueOnce({ status: 200, headers: {} });

    const result = await checkDsServiceHealth();

    expect(mockAxiosGet).toHaveBeenCalledWith(
      'https://bina-harja.streamlit.app',
      expect.objectContaining({ maxRedirects: 0 })
    );
    expect(result.connected).toBe(true);
    expect(result.requires_auth).toBe(false);
    expect(result.warning).toBeNull();
    expect(result.embed_url).toBe('https://bina-harja.streamlit.app/?embed=true');
  });

  it('mendeteksi requires_auth=true jika Streamlit merespons redirect autentikasi (303)', async () => {
    process.env.DS_DASHBOARD_URL = 'https://bina-harja.streamlit.app';
    mockAxiosGet.mockResolvedValueOnce({
      status: 303,
      headers: {
        location: 'https://share.streamlit.io/-/auth/app?redirect_uri=https%3A%2F%2Fbina-harja.streamlit.app%2F',
      },
    });

    const result = await checkDsServiceHealth();

    expect(result.connected).toBe(true);
    expect(result.http_status).toBe(303);
    expect(result.requires_auth).toBe(true);
    expect(result.warning).toContain('Public');
  });

  it('memeriksa endpoint /_stcore/health untuk URL Streamlit lokal', async () => {
    process.env.DS_DASHBOARD_URL = 'http://localhost:8501';
    mockAxiosGet.mockResolvedValueOnce({ status: 200, headers: {} });

    const result = await checkDsServiceHealth();

    expect(mockAxiosGet).toHaveBeenCalledWith(
      'http://localhost:8501/_stcore/health',
      expect.any(Object)
    );
    expect(result.connected).toBe(true);
  });

  it('mengembalikan connected=false saat server Streamlit timeout atau offline', async () => {
    process.env.DS_DASHBOARD_URL = 'https://bina-harja.streamlit.app';
    mockAxiosGet.mockRejectedValueOnce(new Error('timeout of 15000ms exceeded'));

    const result = await checkDsServiceHealth();

    expect(result.connected).toBe(false);
    expect(result.error).toContain('timeout');
  });
});