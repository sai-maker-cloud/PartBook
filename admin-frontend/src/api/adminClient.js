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

export async function tryRefreshAdminSession() {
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
  }
}

export async function adminApi(path, options = {}) {
  const { method = 'GET', body, isFormData = false, retryOnAuth = true } = options;
  const headers = {};
  const token = getAdminToken();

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

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined
  });

  if (res.status === 401 && retryOnAuth && !path.startsWith('/admin/auth/')) {
    const refreshed = await tryRefreshAdminSession();
    if (refreshed) {
      return adminApi(path, { ...options, retryOnAuth: false });
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const err = new Error(payload?.message || 'Admin request failed');
    err.status = res.status;
    err.errors = payload?.errors;
    throw err;
  }

  return payload;
}

export async function adminDownloadOrderReport(orderId, orderNumber) {
  const token = getAdminToken();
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
  const token = getAdminToken();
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
