const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function getToken() {
  return localStorage.getItem('sb_token');
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && !path.includes('/api/auth/login')) {
    localStorage.removeItem('sb_token');
    localStorage.removeItem('sb_user');
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) throw new Error('Export failed');
    return await res.text();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) =>
    apiRequest(path, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  put: (path, body) =>
    apiRequest(path, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  delete: (path) => apiRequest(path, { method: 'DELETE' }),
};

export function formatMoney(amount, currency = 'USD') {
  const num = Number(amount || 0);
  const symbols = { USD: '$', EGP: 'EGP ', EUR: '€', GBP: '£', SAR: 'SAR ' };
  const sym = symbols[currency] || '$';
  return `${sym}${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
