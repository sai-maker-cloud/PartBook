import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function OtpVerifyBanner() {
  const { user, openAuthModal } = useAuth();
  if (!user || (user.isVerified && user.shopAddress)) return null;

  return (
    <div className="bg-black text-white border-b border-[#1A1A1A]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            {!user.isVerified
              ? 'Your account requires 6-digit Mobile OTP 2FA verification before you can place orders.'
              : 'Please complete your Shop Delivery Address before checkout.'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-3 py-1 bg-white text-black font-semibold hover:bg-[#E5E5E5]"
        >
          Complete Verification
        </button>
      </div>
    </div>
  );
}
