import React from 'react';
import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function Footer() {
  const { language, setLanguage, languages, t } = useLanguage();

  return (
    <footer className="border-t border-[#E5E5E5] bg-[#F8F9FA] mt-16">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
        <div>
          <p className="font-bold text-sm tracking-tight text-black">PARTBOOK</p>
          <p className="text-[#525252] mt-2 leading-relaxed max-w-xs">
            {t('footer_about')}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-wider text-black mb-2">
            {t('footer_portalTitle')}
          </p>
          <ul className="space-y-1.5 text-[#525252]">
            <li>
              <Link to="/" className="hover:text-black">{t('footer_browseCatalog')}</Link>
            </li>
            <li>
              <Link to="/request-part" className="hover:text-black">{t('footer_requestUnavailable')}</Link>
            </li>
            <li>
              <Link to="/cart" className="hover:text-black">{t('footer_cartCheckout')}</Link>
            </li>
            <li>
              <Link to="/dashboard" className="hover:text-black">{t('footer_trackOrders')}</Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-wider text-black mb-2">
            {t('footer_securityTitle')}
          </p>
          <p className="text-[#525252] leading-relaxed">
            {t('footer_securityBody')}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-wider text-black mb-2 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" /> {t('footer_languageTitle')}
          </p>
          <p className="text-[#525252] mb-2.5">{t('footer_languageHint')}</p>
          <div className="flex flex-wrap gap-2">
            {languages.map((lang) => {
              const active = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 text-xs font-medium border transition-all duration-150 active:scale-[0.97] ${
                    active
                      ? 'bg-black text-white border-black font-semibold'
                      : 'bg-white text-black border-[#E5E5E5] hover:border-black'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="border-t border-[#E5E5E5] py-4 text-center text-[11px] text-[#525252]">
        &copy; {new Date().getFullYear()} {t('footer_rights')}
      </div>
    </footer>
  );
}
