const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const ACCESS_TOKEN_KEY = 'pb_user_access_token';

export function getAccessToken() {
  return sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setAccessToken(token) {
  if (token) {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  }
}

function readCookie(name) {
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

export async function ensureCsrfToken() {
  let token = readCookie('pb_csrf_token');
  if (!token) {
    const res = await fetch(`${API_BASE}/csrf-token`, { credentials: 'include' });
    const data = await res.json();
    token = data.csrfToken || readCookie('pb_csrf_token');
  }
  return token;
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, isFormData = false, retryOnAuth = true, signal } = options;
  const headers = {};
  const token = getAccessToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (path.includes('/auth/refresh') || path.includes('/auth/logout')) {
    const csrf = await ensureCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    signal,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined
  });

  if (res.status === 401 && retryOnAuth && !path.startsWith('/auth/')) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiRequest(path, { ...options, retryOnAuth: false });
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const err = new Error(payload?.message || 'Request failed');
    err.status = res.status;
    err.code = payload?.code;
    err.errors = payload?.errors;
    throw err;
  }

  return payload;
}

export async function tryRefreshSession() {
  try {
    const csrf = await ensureCsrfToken();
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: csrf ? { 'X-CSRF-Token': csrf } : {}
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (data.accessToken) {
      setAccessToken(data.accessToken);
      return data;
    }
    return false;
  } catch {
    return false;
  }
}

export async function downloadPdfReport(orderId, orderNumber) {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/orders/${orderId}/report`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include'
  });
  if (!res.ok) {
    throw new Error('Unable to download Order Report PDF');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${orderNumber}-Order-Report.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
