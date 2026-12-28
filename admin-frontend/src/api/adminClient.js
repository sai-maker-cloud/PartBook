const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const ADMIN_TOKEN_KEY = 'pb_admin_access_token';

export function getAdminToken() {
  return sessionStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token) {
  if (token) {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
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

let inflightRefreshPromise = null;

function isTokenExpiringSoon(token, bufferSeconds = 60) {
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    if (!payload?.exp) return false;
    return Date.now() >= (payload.exp - bufferSeconds) * 1000;
  } catch {
    return false;
  }
}

export async function tryRefreshAdminSession() {
  if (inflightRefreshPromise) {
    return inflightRefreshPromise;
  }
  inflightRefreshPromise = (async () => {
    try {
      const csrf = await ensureCsrfToken();
      const res = await fetch(`${API_BASE}/admin/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'X-CSRF-Token': csrf } : {}
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data.accessToken) {
        setAdminToken(data.accessToken);
        return data;
      }
      return false;
    } catch {
      return false;
    } finally {
      inflightRefreshPromise = null;
    }
  })();
  return inflightRefreshPromise;
}

export async function adminApi(path, options = {}) {
  const { method = 'GET', body, isFormData = false, retryOnAuth = true } = options;
  const isRefreshableAuthPath =
    !path.startsWith('/admin/auth/') || path === '/admin/auth/me';

  let token = getAdminToken();
  if (retryOnAuth && isRefreshableAuthPath && isTokenExpiringSoon(token)) {
    const refreshed = await tryRefreshAdminSession();
    if (refreshed?.accessToken) {
      token = refreshed.accessToken;
    }
  }

  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (path.includes('/admin/auth/refresh') || path.includes('/admin/auth/logout')) {
    const csrf = await ensureCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch (netErr) {
    const err = new Error(
      'Network error while reaching the server. Please check your connection and try again.'
    );
    err.cause = netErr;
    throw err;
  }

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json() : await res.text();

  const shouldRetryForExpiry =
    retryOnAuth &&
    isRefreshableAuthPath &&
    (res.status === 401 ||
      (res.status === 403 &&
        (payload?.code === 'TOKEN_EXPIRED' ||
          String(payload?.message || '').toLowerCase().includes('expired'))));

  if (shouldRetryForExpiry) {
    const refreshed = await tryRefreshAdminSession();
    if (refreshed) {
      return adminApi(path, { ...options, retryOnAuth: false });
    }
    const err = new Error('Your admin session expired. Please sign in again.');
    err.status = 401;
    err.code = 'ADMIN_SESSION_EXPIRED';
    throw err;
  }

  if (!res.ok) {
    let fallbackMessage = 'Admin request failed';
    if (res.status === 413) {
      fallbackMessage = 'Uploaded photo is too large. Please try a smaller image.';
    } else if (res.status >= 502) {
      fallbackMessage = 'Server is temporarily busy or restarting. Please wait a moment and retry.';
    }
    const err = new Error(
      (typeof payload === 'object' && payload?.message) || fallbackMessage
    );
    err.status = res.status;
    err.errors = typeof payload === 'object' ? payload?.errors : undefined;
    throw err;
  }

  return payload;
}

export async function adminDownloadOrderReport(orderId, orderNumber) {
  let token = getAdminToken();
  if (isTokenExpiringSoon(token)) {
    const refreshed = await tryRefreshAdminSession();
    if (refreshed?.accessToken) token = refreshed.accessToken;
  }
  const res = await fetch(`${API_BASE}/admin/orders/${orderId}/report`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include'
  });
  if (!res.ok) {
    throw new Error('Failed to download Order Report PDF');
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

export async function adminDownloadOrdersCsv() {
  let token = getAdminToken();
  if (isTokenExpiringSoon(token)) {
    const refreshed = await tryRefreshAdminSession();
    if (refreshed?.accessToken) token = refreshed.accessToken;
  }
  const res = await fetch(`${API_BASE}/admin/orders/export/csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include'
  });
  if (!res.ok) {
    throw new Error('Failed to export GST Orders CSV');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'partbook-orders-gst-report.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
