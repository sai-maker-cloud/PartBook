import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  adminApi,
  ensureCsrfToken,
  getAdminToken,
  setAdminToken,
  tryRefreshAdminSession
} from '../api/adminClient';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAdminSession = useCallback(async () => {
    setLoading(true);
    try {
      await ensureCsrfToken();
      if (getAdminToken()) {
        const res = await adminApi('/admin/auth/me');
        setAdmin(res.admin);
        localStorage.setItem('pb_admin_has_session', '1');
      } else if (localStorage.getItem('pb_admin_has_session') === '1') {
        const refreshed = await tryRefreshAdminSession();
        if (refreshed?.admin) {
          setAdmin(refreshed.admin);
        } else {
          localStorage.removeItem('pb_admin_has_session');
        }
      }
    } catch {
      localStorage.removeItem('pb_admin_has_session');
      setAdminToken(null);
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminSession();
  }, [loadAdminSession]);

  const login = async (email, password) => {
    const res = await adminApi('/admin/auth/login', {
      method: 'POST',
      body: { email, password }
    });
    setAdminToken(res.accessToken);
    localStorage.setItem('pb_admin_has_session', '1');
    setAdmin(res.admin);
    return res;
  };

  const logout = async () => {
    try {
      await adminApi('/admin/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    } finally {
      localStorage.removeItem('pb_admin_has_session');
      setAdminToken(null);
      setAdmin(null);
    }
  };

  return (
    <AdminAuthContext.Provider value={{ admin, loading, login, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  return useContext(AdminAuthContext);
}
