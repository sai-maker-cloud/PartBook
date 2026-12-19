import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  ensureCsrfToken,
  getAccessToken,
  setAccessToken,
  tryRefreshSession
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState('login');

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      await ensureCsrfToken();
      if (getAccessToken()) {
        const res = await apiRequest('/auth/me');
        setUser(res.user);
        localStorage.setItem('pb_user_has_session', '1');
      } else if (localStorage.getItem('pb_user_has_session') === '1') {
        const refreshed = await tryRefreshSession();
        if (refreshed?.user) {
          setUser(refreshed.user);
        } else {
          localStorage.removeItem('pb_user_has_session');
        }
      }
    } catch {
      localStorage.removeItem('pb_user_has_session');
      setAccessToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const openAuthModal = (tab = 'login') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  };

  const closeAuthModal = () => setAuthModalOpen(false);

  const register = async (form) => {
    const res = await apiRequest('/auth/register', { method: 'POST', body: form });
    setAccessToken(res.accessToken);
    localStorage.setItem('pb_user_has_session', '1');
    setUser(res.user);
    return res;
  };

  const login = async (form) => {
    const res = await apiRequest('/auth/login', { method: 'POST', body: form });
    setAccessToken(res.accessToken);
    localStorage.setItem('pb_user_has_session', '1');
    setUser(res.user);
    return res;
  };

  const googleLogin = async (idToken) => {
    const res = await apiRequest('/auth/google', { method: 'POST', body: { idToken } });
    setAccessToken(res.accessToken);
    localStorage.setItem('pb_user_has_session', '1');
    setUser(res.user);
    return res;
  };

  const completeOnboarding = async (form) => {
    const res = await apiRequest('/auth/google-onboarding', { method: 'POST', body: form });
    setUser(res.user);
    return res;
  };

  const verifyOtp = async ({ otp, purpose = 'registration' }) => {
    const res = await apiRequest('/auth/verify-otp', {
      method: 'POST',
      body: { otp, purpose }
    });
    if (res.accessToken) setAccessToken(res.accessToken);
    setUser(res.user);
    return res;
  };

  const resendOtp = async ({ mobileNumber, purpose = 'registration' } = {}) => {
    return apiRequest('/auth/resend-otp', {
      method: 'POST',
      body: { ...(mobileNumber ? { mobileNumber } : {}), purpose }
    });
  };

  const updateProfile = async (payload) => {
    const res = await apiRequest('/auth/me', { method: 'PUT', body: payload });
    setUser(res.user);
    return res;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    } finally {
      localStorage.removeItem('pb_user_has_session');
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authModalOpen,
        authModalTab,
        setAuthModalTab,
        openAuthModal,
        closeAuthModal,
        register,
        login,
        googleLogin,
        completeOnboarding,
        verifyOtp,
        resendOtp,
        updateProfile,
        logout,
        reloadUser: loadSession
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
