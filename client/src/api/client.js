const API_BASE = '/api';

export function getStoredToken() {
  try { return localStorage.getItem('sayarti_token') || ''; } catch { return ''; }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem('sayarti_token', token);
    else localStorage.removeItem('sayarti_token');
  } catch {}
}

export async function apiRequest(path, { method = 'GET', body, headers = {}, isForm = false } = {}) {
  const token = getStoredToken();
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (!isForm && body !== undefined) reqHeaders['Content-Type'] = 'application/json';

  const resp = await fetch(`${API_BASE}${path}`, {
    method,
    headers: reqHeaders,
    body: isForm ? body : (body !== undefined ? JSON.stringify(body) : undefined),
  });

  const contentType = resp.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await resp.json() : await resp.text();
  if (!resp.ok) {
    const err = new Error(typeof data === 'object' ? (data.error || 'Request failed') : 'Request failed');
    err.status = resp.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function formatEgp(value, lang = 'ar') {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-EG', {
    maximumFractionDigits: 2,
  }).format(num);
  return lang === 'ar' ? `${formatted} ج.م` : `${formatted} EGP`;
}

export function formatDate(value, lang = 'ar') {
  if (!value) return '—';
  const d = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: value.includes(':') ? 'short' : undefined,
  }).format(d);
}
