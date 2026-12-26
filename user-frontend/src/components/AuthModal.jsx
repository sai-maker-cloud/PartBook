import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function AuthModal() {
  const { t } = useLanguage();
  const {
    user,
    authModalOpen,
    authModalTab,
    setAuthModalTab,
    closeAuthModal,
    login,
    register,
    googleLogin,
    completeOnboarding,
    verifyOtp,
    resendOtp
  } = useAuth();

  const [step, setStep] = useState('auth'); // 'auth' | 'otp' | 'google_onboarding'
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    password: '',
    mobileNumber: '+91',
    address: ''
  });
  const [onboardForm, setOnboardForm] = useState({
    fullName: '',
    mobileNumber: '+91',
    address: ''
  });
  const [otpCode, setOtpCode] = useState('');
  const [otpPurpose, setOtpPurpose] = useState('registration');
  const [resetForm, setResetForm] = useState({ email: '', otp: '', newPassword: '' });
  const googleBtnRef = useRef(null);

  useEffect(() => {
    if (!authModalOpen) {
      setError('');
      setInfo('');
      return;
    }
    if (user && !user.isVerified) {
      const userAddress = user.address || user.shopAddress || '';
      setOnboardForm((prev) => ({
        ...prev,
        fullName: user.fullName || prev.fullName,
        address: userAddress || prev.address
      }));
      setStep(user.authProvider === 'google' && !userAddress ? 'google_onboarding' : 'otp');
    } else {
      setStep('auth');
    }
  }, [authModalOpen, user]);

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!authModalOpen || step !== 'auth' || !clientId || clientId.includes('your-google-client-id')) {
      return undefined;
    }

    window.__pbGsiCallback = async (response) => {
      setError('');
      setBusy(true);
      try {
        const res = await googleLogin(response.credential);
        if (res.user.needsOnboarding) {
          setOnboardForm((prev) => ({
            ...prev,
            fullName: res.user.fullName || prev.fullName,
            address: res.user.address || res.user.shopAddress || prev.address
          }));
          setStep(
            res.user.authProvider === 'google' && !(res.user.address || res.user.shopAddress)
              ? 'google_onboarding'
              : 'otp'
          );
        } else {
          closeAuthModal();
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    };

    let cancelled = false;
    const renderGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) {
        return false;
      }
      googleBtnRef.current.innerHTML = '';
      if (window.__pbGsiClientInitialized !== clientId) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => window.__pbGsiCallback?.(response)
        });
        window.__pbGsiClientInitialized = clientId;
      }
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 340
      });
      return true;
    };

    if (!renderGoogleButton()) {
      const interval = setInterval(() => {
        if (renderGoogleButton()) {
          clearInterval(interval);
        }
      }, 200);
      return () => {
        cancelled = true;
        clearInterval(interval);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [authModalOpen, step, authModalTab, googleLogin, closeAuthModal]);

  if (!authModalOpen) return null;

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await login(loginForm);
      if (!res.user.isVerified) {
        setStep('otp');
      } else {
        closeAuthModal();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await register(regForm);
      setOtpPurpose('registration');
      setInfo(
        t('auth_otpSentInfo', { target: res.otp?.maskedEmail || 'Gmail' })
      );
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOnboarding = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await completeOnboarding(onboardForm);
      setOtpPurpose('google_onboarding');
      setInfo(
        t('auth_otpSentInfo', { target: res.otp?.maskedEmail || 'Gmail' })
      );
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await verifyOtp({ otp: otpCode, purpose: otpPurpose });
      closeAuthModal();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await resendOtp({ purpose: otpPurpose });
      setInfo(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: { email: resetForm.email }
      });
      setInfo(res.message);
      setStep('reset_confirm');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: resetForm
      });
      setInfo(res.message);
      setResetForm({ email: '', otp: '', newPassword: '' });
      setAuthModalTab('login');
      setStep('auth');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#18181B]/65 backdrop-blur-sm flex items-center justify-center p-4 pb-modal-backdrop">
      <div className="w-full max-w-md bg-white border border-[#E4E4E7] rounded-3xl overflow-hidden shadow-2xl max-h-[92vh] overflow-y-auto pb-modal-panel">
        <div className="px-6 py-4 bg-[#18181B] text-[#FAFAFA] border-b-4 border-[#F97316] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider">
              {step === 'otp'
                ? t('auth_titleOtp')
                : step === 'google_onboarding'
                  ? t('auth_titleOnboarding')
                  : step === 'forgot' || step === 'reset_confirm'
                    ? t('auth_titleReset')
                    : t('auth_titleDefault')}
            </h2>
            <p className="text-[11px] text-[#A3A3A3]">
              {t('auth_subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label={t('auth_closeAria')}
            className="text-[#FAFAFA] hover:text-[#F97316] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 border border-[#F97316] bg-[#FFF7ED] rounded-xl text-xs font-medium text-[#18181B] pb-slide-down">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 p-3 border border-[#E4E4E7] bg-[#FAFAFA] rounded-xl text-xs text-[#18181B] pb-slide-down">
              {info}
            </div>
          )}

          <div key={step} className="pb-tab-panel">
          {step === 'auth' && (
            <>
              <div className="grid grid-cols-2 rounded-full bg-[#FAFAFA] border border-[#E4E4E7] p-1 mb-5">
                <button
                  type="button"
                  onClick={() => setAuthModalTab('login')}
                  className={`py-2 rounded-full text-xs font-bold uppercase transition-all duration-150 ${
                    authModalTab === 'login' ? 'bg-[#18181B] text-[#FAFAFA] shadow-sm' : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {t('auth_tabSignIn')}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalTab('register')}
                  className={`py-2 rounded-full text-xs font-bold uppercase transition-all duration-150 ${
                    authModalTab === 'register' ? 'bg-[#18181B] text-[#FAFAFA] shadow-sm' : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {t('auth_tabRegister')}
                </button>
              </div>

              {authModalTab === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('auth_emailLabel')}</label>
                    <input
                      type="email"
                      required
                      value={loginForm.email}
                      onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                      className="pb-input"
                      placeholder="name@gmail.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('auth_passwordLabel')}</label>
                    <input
                      type="password"
                      required
                      value={loginForm.password}
                      onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                      className="pb-input"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                    {busy ? t('auth_signingIn') : t('common_signIn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfo('');
                      setResetForm({ email: loginForm.email, otp: '', newPassword: '' });
                      setStep('forgot');
                    }}
                    className="w-full text-center text-xs text-[#525252] underline hover:text-black"
                  >
                    {t('auth_forgotPass')}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('auth_fullNameReq')}</label>
                    <input
                      type="text"
                      required
                      value={regForm.fullName}
                      onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                      className="pb-input"
                      placeholder="Rajesh Sharma"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('auth_gmailReq')}</label>
                    <input
                      type="email"
                      required
                      value={regForm.email}
                      onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                      className="pb-input"
                      placeholder="rajesh.sharma@gmail.com"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold mb-1">{t('auth_mobileReq')}</label>
                      <input
                        type="tel"
                        required
                        value={regForm.mobileNumber}
                        onChange={(e) => setRegForm({ ...regForm, mobileNumber: e.target.value })}
                        className="pb-input"
                        placeholder="+919876543210"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">{t('auth_passwordReq')}</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={regForm.password}
                        onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                        className="pb-input"
                        placeholder={t('auth_min8')}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('auth_addressReq')}</label>
                    <textarea
                      required
                      rows={2}
                      value={regForm.address}
                      onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                      className="pb-input"
                      placeholder={t('auth_addressPlaceholder')}
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                    {busy ? t('auth_creatingOtp') : t('auth_registerBtn')}
                  </button>
                </form>
              )}

              <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#A3A3A3]">
                <div className="flex-1 h-px bg-[#E5E5E5]" />
                <span>{t('auth_orGoogle')}</span>
                <div className="flex-1 h-px bg-[#E5E5E5]" />
              </div>

              <div ref={googleBtnRef} className="flex justify-center" />
              {(!import.meta.env.VITE_GOOGLE_CLIENT_ID ||
                import.meta.env.VITE_GOOGLE_CLIENT_ID.includes('your-google-client-id')) && (
                <p className="text-[11px] text-center text-[#525252] border border-[#E5E5E5] bg-[#F8F9FA] p-2.5">
                  Configure <code>VITE_GOOGLE_CLIENT_ID</code> to enable one-click Google OAuth 2.0 Sign-In.
                </p>
              )}
            </>
          )}

          {step === 'google_onboarding' && (
            <form onSubmit={handleGoogleOnboarding} className="space-y-3.5">
              <p className="text-xs text-[#525252]">
                {t('auth_googleNotice')}
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_fullNameReq')}</label>
                <input
                  type="text"
                  required
                  value={onboardForm.fullName}
                  onChange={(e) => setOnboardForm({ ...onboardForm, fullName: e.target.value })}
                  className="pb-input"
                  placeholder={t('auth_fullNameReq').replace(' *', '')}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_mobileReq')}</label>
                <input
                  type="tel"
                  required
                  value={onboardForm.mobileNumber}
                  onChange={(e) => setOnboardForm({ ...onboardForm, mobileNumber: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_addressReq')}</label>
                <textarea
                  required
                  rows={2}
                  value={onboardForm.address}
                  onChange={(e) => setOnboardForm({ ...onboardForm, address: e.target.value })}
                  className="pb-input"
                  placeholder={t('auth_addressPlaceholder')}
                />
              </div>
              <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                {busy ? t('auth_savingOtp') : t('auth_saveOnboard')}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-start gap-2.5 p-3 border border-[#E5E5E5] bg-[#F8F9FA] text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>
                    {t('auth_otpDesc')}
                  </p>
                  <p className="text-[#525252]">
                    {t('auth_otpSpam')}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_otpLabel')}</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="pb-input text-center font-mono text-lg tracking-[0.4em]"
                  placeholder="000000"
                />
              </div>

              <button type="submit" disabled={busy || otpCode.length !== 6} className="w-full pb-btn-primary">
                {busy ? t('auth_verifying') : t('auth_verifyOtpBtn')}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleResend}
                className="w-full pb-btn-secondary text-xs"
              >
                {t('auth_resendOtpBtn')}
              </button>
            </form>
          )}

          {step === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-xs text-[#525252]">
                {t('auth_forgotDesc')}
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_regEmailReq')}</label>
                <input
                  type="email"
                  required
                  value={resetForm.email}
                  onChange={(e) => setResetForm({ ...resetForm, email: e.target.value })}
                  className="pb-input"
                  placeholder="name@gmail.com"
                />
              </div>
              <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                {busy ? t('auth_sendingCode') : t('auth_sendResetBtn')}
              </button>
              <button
                type="button"
                onClick={() => setStep('auth')}
                className="w-full pb-btn-secondary text-xs"
              >
                {t('auth_backToSignIn')}
              </button>
            </form>
          )}

          {step === 'reset_confirm' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <p className="text-xs text-[#525252] border border-[#E5E5E5] bg-[#F8F9FA] p-3">
                {t('auth_resetCheckInbox')}
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_resetCodeLabel')}</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  value={resetForm.otp}
                  onChange={(e) =>
                    setResetForm({ ...resetForm, otp: e.target.value.replace(/\D/g, '') })
                  }
                  className="pb-input text-center font-mono text-lg tracking-[0.4em]"
                  placeholder="000000"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('auth_newPassLabel')}</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetForm.newPassword}
                  onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })}
                  className="pb-input"
                />
              </div>
              <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                {busy ? t('auth_resetting') : t('auth_resetPassBtn')}
              </button>
            </form>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
