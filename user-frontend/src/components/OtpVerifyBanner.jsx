import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function OtpVerifyBanner() {
  const { user, openAuthModal } = useAuth();
  const { t } = useLanguage();
  if (!user || (user.isVerified && (user.address || user.shopAddress))) return null;

  return (
    <div className="bg-[#18181B] text-[#FAFAFA] border-b border-[#27272A] pb-slide-down">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#F97316]" />
          <span>
            {!user.isVerified ? t('banner_otpRequired') : t('banner_addressRequired')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-4 py-1.5 rounded-full bg-[#F97316] text-white font-semibold hover:bg-[#EA580C] transition-all duration-150 active:scale-[0.97]"
        >
          {t('banner_completeVerification')}
        </button>
      </div>
    </div>
  );
}
