import React from 'react';
import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function Footer() {
  const { language, setLanguage, languages, t } = useLanguage();

  return (
    <footer className="bg-[#18181B] text-[#FAFAFA] mt-16 border-t-4 border-[#F97316]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F97316] text-white flex items-center justify-center font-extrabold text-sm tracking-tight">
              PB
            </div>
            <p className="font-extrabold text-base tracking-tight text-[#FAFAFA]">PARTBOOK</p>
          </div>
          <p className="text-[#A1A1AA] mt-3 leading-relaxed max-w-xs">
            {t('footer_about')}
          </p>
        </div>

        <div>
          <p className="font-bold uppercase tracking-wider text-[#F97316] mb-3">
            {t('footer_portalTitle')}
          </p>
          <ul className="space-y-2 text-[#D4D4D8]">
            <li>
              <Link to="/" className="hover:text-[#F97316] transition-colors duration-150">
                {t('footer_browseCatalog')}
              </Link>
            </li>
            <li>
              <Link to="/request-part" className="hover:text-[#F97316] transition-colors duration-150">
                {t('footer_requestUnavailable')}
              </Link>
            </li>
            <li>
              <Link to="/cart" className="hover:text-[#F97316] transition-colors duration-150">
                {t('footer_cartCheckout')}
              </Link>
            </li>
            <li>
              <Link to="/dashboard" className="hover:text-[#F97316] transition-colors duration-150">
                {t('footer_trackOrders')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="font-bold uppercase tracking-wider text-[#F97316] mb-3">
            {t('footer_securityTitle')}
          </p>
          <p className="text-[#A1A1AA] leading-relaxed">
            {t('footer_securityBody')}
          </p>
        </div>

        <div>
          <p className="font-bold uppercase tracking-wider text-[#F97316] mb-3 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" /> {t('footer_languageTitle')}
          </p>
          <p className="text-[#A1A1AA] mb-3">{t('footer_languageHint')}</p>
          <div className="flex flex-wrap gap-2">
            {languages.map((lang) => {
              const active = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  aria-pressed={active}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-[0.97] ${
                    active
                      ? 'bg-[#F97316] text-white border-[#F97316]'
                      : 'bg-[#27272A] text-[#FAFAFA] border-[#3F3F46] hover:border-[#F97316] hover:text-[#F97316]'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="border-t border-[#27272A] py-4 text-center text-[11px] text-[#A1A1AA]">
        &copy; {new Date().getFullYear()} {t('footer_rights')}
      </div>
    </footer>
  );
}
