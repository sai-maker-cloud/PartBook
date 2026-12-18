import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AuthModal() {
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
  const [devOtp, setDevOtp] = useState('');
  const [busy, setBusy] = useState(false);

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    password: '',
    mobileNumber: '+91',
    shopName: '',
    shopAddress: '',
    gstin: ''
  });
  const [onboardForm, setOnboardForm] = useState({
    mobileNumber: '+91',
    shopName: '',
    shopAddress: '',
    gstin: ''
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
      setStep(user.authProvider === 'google' && !user.shopAddress ? 'google_onboarding' : 'otp');
    } else {
      setStep('auth');
    }
  }, [authModalOpen, user]);

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!authModalOpen || step !== 'auth' || !clientId || clientId.includes('your-google-client-id')) {
      return undefined;
    }

    let cancelled = false;
    const renderGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) {
        return false;
      }
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          setError('');
          setBusy(true);
          try {
            const res = await googleLogin(response.credential);
            if (res.user.needsOnboarding) {
              setStep('google_onboarding');
            } else {
              closeAuthModal();
            }
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }
      });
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
      setDevOtp(res.otp?.devOtpPreview || '');
      setInfo(`6-digit OTP sent to ${res.otp?.maskedMobile || 'your mobile'}`);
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
      setDevOtp(res.otp?.devOtpPreview || '');
      setInfo(`6-digit OTP sent to ${res.otp?.maskedMobile || 'your mobile'}`);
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
      setDevOtp(res.otp?.devOtpPreview || '');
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
      setDevOtp(res.devOtpPreview || '');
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
      setDevOtp('');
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
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-black shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 bg-black text-white flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider">
              {step === 'otp'
                ? 'Mobile OTP 2FA Verification'
                : step === 'google_onboarding'
                  ? 'Complete Shop & Mobile Setup'
                  : step === 'forgot' || step === 'reset_confirm'
                    ? 'Password Recovery'
                    : 'Partbook Account'}
            </h2>
            <p className="text-[11px] text-[#A3A3A3]">
              Verified Auto Shops &amp; Vehicle Owners
            </p>
          </div>
          <button type="button" onClick={closeAuthModal} className="text-white hover:text-[#A3A3A3]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 border border-black bg-[#F8F9FA] text-xs font-medium text-black">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 p-3 border border-[#E5E5E5] bg-[#F8F9FA] text-xs text-[#1A1A1A]">
              {info}
            </div>
          )}

          {step === 'auth' && (
            <>
              <div className="grid grid-cols-2 border border-black mb-5">
                <button
                  type="button"
                  onClick={() => setAuthModalTab('login')}
                  className={`py-2 text-xs font-semibold uppercase ${
                    authModalTab === 'login' ? 'bg-black text-white' : 'bg-white text-black'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalTab('register')}
                  className={`py-2 text-xs font-semibold uppercase ${
                    authModalTab === 'register' ? 'bg-black text-white' : 'bg-white text-black'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authModalTab === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Gmail / Email Address</label>
                    <input
                      type="email"
                      required
                      value={loginForm.email}
                      onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                      className="pb-input"
                      placeholder="garage@gmail.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Password</label>
                    <input
                      type="password"
                      required
                      value={loginForm.password}
                      onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                      className="pb-input"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                    {busy ? 'Signing in...' : 'Sign In'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfo('');
                      setDevOtp('');
                      setResetForm({ email: loginForm.email, otp: '', newPassword: '' });
                      setStep('forgot');
                    }}
                    className="w-full text-center text-xs text-[#525252] underline hover:text-black"
                  >
                    Forgot password?
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Full Name *</label>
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
                    <label className="block text-xs font-semibold mb-1">Gmail Address *</label>
                    <input
                      type="email"
                      required
                      value={regForm.email}
                      onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                      className="pb-input"
                      placeholder="rajesh.motors@gmail.com"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Mobile Number *</label>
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
                      <label className="block text-xs font-semibold mb-1">Password *</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={regForm.password}
                        onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                        className="pb-input"
                        placeholder="Min 8 chars"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Shop / Garage Name</label>
                      <input
                        type="text"
                        value={regForm.shopName}
                        onChange={(e) => setRegForm({ ...regForm, shopName: e.target.value })}
                        className="pb-input"
                        placeholder="Optional for owners"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">GSTIN (B2B)</label>
                      <input
                        type="text"
                        value={regForm.gstin}
                        onChange={(e) => setRegForm({ ...regForm, gstin: e.target.value })}
                        className="pb-input"
                        placeholder="Optional"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Shop / Delivery Address *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={regForm.shopAddress}
                      onChange={(e) => setRegForm({ ...regForm, shopAddress: e.target.value })}
                      className="pb-input"
                      placeholder="Full workshop or delivery street address, city, PIN"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                    {busy ? 'Creating Account & Sending OTP...' : 'Register & Send Mobile OTP'}
                  </button>
                </form>
              )}

              <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#A3A3A3]">
                <div className="flex-1 h-px bg-[#E5E5E5]" />
                <span>Or Continue With Google</span>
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
                First-time Google users must verify a mobile number via 6-digit OTP and save a Shop Delivery Address before placing orders.
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={onboardForm.mobileNumber}
                  onChange={(e) => setOnboardForm({ ...onboardForm, mobileNumber: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Shop / Garage Name</label>
                <input
                  type="text"
                  value={onboardForm.shopName}
                  onChange={(e) => setOnboardForm({ ...onboardForm, shopName: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Shop Delivery Address *</label>
                <textarea
                  required
                  rows={2}
                  value={onboardForm.shopAddress}
                  onChange={(e) => setOnboardForm({ ...onboardForm, shopAddress: e.target.value })}
                  className="pb-input"
                />
              </div>
              <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                {busy ? 'Saving & Sending OTP...' : 'Save Address & Send 6-Digit OTP'}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-start gap-2.5 p-3 border border-[#E5E5E5] bg-[#F8F9FA] text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  Enter the 6-digit OTP sent to your mobile number. Valid for 5 minutes (maximum 3 attempts).
                </div>
              </div>

              {devOtp && (
                <div className="p-2.5 border border-black bg-[#F8F9FA] text-xs text-center">
                  Development OTP Preview: <strong className="font-mono text-sm">{devOtp}</strong>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">6-Digit OTP</label>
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
                {busy ? 'Verifying...' : 'Verify Mobile Number'}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleResend}
                className="w-full pb-btn-secondary text-xs"
              >
                Resend 6-Digit OTP
              </button>
            </form>
          )}

          {step === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-xs text-[#525252]">
                Enter your registered email address. We will send a 6-digit reset code to your email and verified mobile.
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">Registered Email *</label>
                <input
                  type="email"
                  required
                  value={resetForm.email}
                  onChange={(e) => setResetForm({ ...resetForm, email: e.target.value })}
                  className="pb-input"
                  placeholder="garage@gmail.com"
                />
              </div>
              <button type="submit" disabled={busy} className="w-full pb-btn-primary">
                {busy ? 'Sending Code...' : 'Send 6-Digit Reset Code'}
              </button>
              <button
                type="button"
                onClick={() => setStep('auth')}
                className="w-full pb-btn-secondary text-xs"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {step === 'reset_confirm' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              {devOtp && (
                <div className="p-2.5 border border-black bg-[#F8F9FA] text-xs text-center">
                  Development Reset OTP Preview: <strong className="font-mono text-sm">{devOtp}</strong>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">6-Digit Reset Code *</label>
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
                <label className="block text-xs font-semibold mb-1">New Password (Min 8 chars) *</label>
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
                {busy ? 'Resetting Password...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
