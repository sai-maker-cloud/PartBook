import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Car,
  ChevronDown,
  Globe,
  LogOut,
  Package,
  Search,
  ShoppingBag,
  User,
  Wrench,
  X
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';

const CATEGORIES = [
  'All Parts',
  'Engine & Drivetrain',
  'Braking System',
  'Wheels & Alloys',
  'Suspension & Steering',
  'Electrical & Lighting',
  'Filters & Fluids',
  'Clutch & Transmission',
  'Body & Mirrors',
  'Cooling & HVAC',
  'Exhaust & Emissions',
  'Tools & Workshop'
];

function HighlightMatch({ text, query }) {
  const source = String(text || '');
  const tokens = String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!source || tokens.length === 0) return <>{source}</>;

  const escaped = tokens
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const splitRegex = new RegExp(`(${escaped})`, 'ig');
  const matchCheck = new RegExp(`^(${escaped})$`, 'i');
  const parts = source.split(splitRegex);

  return (
    <>
      {parts.map((part, idx) =>
        matchCheck.test(part) ? (
          <mark key={idx} className="bg-[#F97316] text-white px-0.5 rounded font-semibold">
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export default function Header({
  searchQuery,
  onSearchSubmit,
  selectedCategory,
  onSelectCategory,
  vehicleFilter,
  onVehicleFilterChange
}) {
  const navigate = useNavigate();
  const { user, openAuthModal, logout } = useAuth();
  const { itemCount } = useCart();
  const { language, setLanguage, languages, t, tCategory, localizeProduct, ensureProductTranslated } = useLanguage();

  const [inputVal, setInputVal] = useState(searchQuery || '');
  const [querySuggestions, setQuerySuggestions] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const desktopSearchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const langMenuRef = useRef(null);
  const activeLang = languages.find((l) => l.code === language) || languages[0];

  useEffect(() => {
    setInputVal(searchQuery || '');
  }, [searchQuery]);

  useEffect(() => {
    suggestions.forEach((item) => ensureProductTranslated(item, language));
  }, [suggestions, language, ensureProductTranslated]);

  useEffect(() => {
    function handleOutside(e) {
      const insideDesktop = desktopSearchRef.current?.contains(e.target);
      const insideMobile = mobileSearchRef.current?.contains(e.target);
      if (!insideDesktop && !insideMobile) {
        setShowSuggestions(false);
      }
      if (langMenuRef.current && !langMenuRef.current.contains(e.target)) {
        setLangMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = inputVal.trim();
    if (trimmed.length < 1) {
      setQuerySuggestions([]);
      setSuggestions([]);
      setSearchLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest(
          `/products/autocomplete?q=${encodeURIComponent(trimmed)}&lang=${encodeURIComponent(
            language || 'en'
          )}`,
          {
            signal: controller.signal
          }
        );
        setQuerySuggestions(res.querySuggestions || []);
        setSuggestions(res.suggestions || []);
        setActiveIndex(-1);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setQuerySuggestions([]);
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
        }
      }
    }, 140);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [inputVal, language]);

  const flatDropdownItems = useMemo(() => {
    const qItems = querySuggestions.map((qs) => ({ kind: 'query', ...qs }));
    const pItems = suggestions.map((p) => ({ kind: 'product', ...p }));
    return [...qItems, ...pItems];
  }, [querySuggestions, suggestions]);

  const executeSearch = (term) => {
    const clean = String(term ?? '').trim();
    setShowSuggestions(false);
    setActiveIndex(-1);
    setInputVal(clean);
    if (onSearchSubmit) {
      onSearchSubmit(clean);
    } else {
      navigate(clean ? `/?q=${encodeURIComponent(clean)}` : '/');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (activeIndex >= 0 && flatDropdownItems[activeIndex]) {
      const selected = flatDropdownItems[activeIndex];
      if (selected.kind === 'query') {
        executeSearch(selected.query);
      } else {
        setShowSuggestions(false);
        navigate(`/parts/${selected._id}`);
      }
      return;
    }
    executeSearch(inputVal);
  };

  const handleKeyDown = (e) => {
    if (!showSuggestions || flatDropdownItems.length === 0) {
      if (e.key === 'Escape') setShowSuggestions(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatDropdownItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatDropdownItems.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      setActiveIndex(-1);
    }
  };

  const trimmedInput = inputVal.trim();
  const dropdownVisible = showSuggestions && trimmedInput.length >= 1;

  const renderSearchBox = (refObj) => (
    <div ref={refObj} className="relative w-full">
      <form onSubmit={handleSubmit} className="flex items-center relative">
        <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={inputVal}
          onFocus={() => setShowSuggestions(true)}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            setInputVal(e.target.value);
            setShowSuggestions(true);
          }}
          placeholder={t('header_searchPlaceholder')}
          aria-label={t('header_searchAria')}
          aria-expanded={dropdownVisible}
          className="w-full h-10 pl-10 pr-20 text-base sm:text-sm rounded-full border border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] placeholder:text-[#71717A] transition-all duration-150 focus:border-[#F97316] focus:shadow-[0_0_0_3px_rgba(249,115,22,0.16)] focus:outline-none focus:bg-white"
        />
        {inputVal.length > 0 && (
          <button
            type="button"
            aria-label={t('header_clearSearch')}
            onClick={() => executeSearch('')}
            className="absolute right-11 top-0 h-10 px-2 flex items-center text-[#71717A] hover:text-[#18181B] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="submit"
          aria-label={t('header_searchAria')}
          className="absolute right-1 h-8 w-8 rounded-full bg-[#18181B] text-[#FAFAFA] flex items-center justify-center hover:bg-[#F97316] transition-all duration-150 active:scale-95 shrink-0"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </form>

      {dropdownVisible && (
        <div className="absolute left-0 right-0 top-12 bg-white border border-[#E4E4E7] rounded-2xl shadow-2xl z-50 max-h-[70vh] overflow-y-auto overflow-hidden pb-dropdown">
          {searchLoading && suggestions.length === 0 && querySuggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-[#52525B]">
              {t('header_searchingParts', { query: trimmedInput })}
            </div>
          ) : flatDropdownItems.length === 0 ? (
            <div className="p-4 text-xs space-y-2">
              <p className="font-medium text-[#18181B]">
                {t('header_noSearchMatch', { query: trimmedInput })}
              </p>
              <Link
                to="/request-part"
                onClick={() => setShowSuggestions(false)}
                className="inline-flex items-center gap-1 underline font-semibold text-[#F97316] hover:text-[#EA580C]"
              >
                {t('header_requestUnavailableLink')} <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {querySuggestions.length > 0 && (
                <div className="border-b border-[#E4E4E7]">
                  <div className="px-3.5 py-2 bg-[#FAFAFA] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    {t('header_relatedSearches')}
                  </div>
                  {querySuggestions.map((qs, idx) => {
                    const isActive = activeIndex === idx;
                    return (
                      <button
                        key={`${qs.type}-${qs.label}`}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeSearch(qs.query)}
                        className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between border-t border-[#E4E4E7] first:border-t-0 transition-colors ${
                          isActive ? 'bg-[#FFF7ED]' : 'hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-[#18181B] min-w-0">
                          <Search className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                          <span className="truncate">
                            <HighlightMatch text={qs.label} query={trimmedInput} />
                          </span>
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-[#52525B] border border-[#E4E4E7] rounded-full px-2 py-0.5 shrink-0 ml-2">
                          {qs.type}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {suggestions.length > 0 && (
                <div>
                  <div className="px-3.5 py-2 bg-[#FAFAFA] text-[10px] font-bold uppercase tracking-wider text-[#52525B] border-b border-[#E4E4E7]">
                    {t('header_matchingParts')}
                  </div>
                  {suggestions.map((item, pIdx) => {
                    const globalIdx = querySuggestions.length + pIdx;
                    const isActive = activeIndex === globalIdx;
                    const localizedItem = localizeProduct(item);
                    return (
                      <button
                        key={item._id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(globalIdx)}
                        onClick={() => {
                          setShowSuggestions(false);
                          navigate(`/parts/${item._id}`);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 border-b border-[#E4E4E7] last:border-b-0 flex items-center justify-between gap-2.5 transition-colors ${
                          isActive ? 'bg-[#FFF7ED]' : 'hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={
                              item.thumbnail ||
                              'https://placehold.co/80x80/FAFAFA/18181B?text=PB'
                            }
                            alt=""
                            className="w-10 h-10 object-cover rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-[#18181B] truncate">
                              <HighlightMatch text={localizedItem.name} query={trimmedInput} />
                            </p>
                            <p className="text-[11px] sm:text-xs text-[#52525B] truncate">
                              <HighlightMatch text={item.brand} query={trimmedInput} /> &bull; {t('common_partNo')}:{' '}
                              <HighlightMatch
                                text={item.partNumber || item.oemNumber || item.sku}
                                query={trimmedInput}
                              />
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs sm:text-sm font-bold text-[#18181B]">
                            &#8377;{Number(item.price).toFixed(0)}
                          </p>
                          <p className="text-[10px] sm:text-[11px] text-[#F97316] font-medium">
                            {item.stock > 0 ? t('common_left', { count: item.stock }) : t('header_out')}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => executeSearch(trimmedInput)}
                className="w-full px-4 py-2.5 bg-[#18181B] hover:bg-[#F97316] text-[#FAFAFA] text-xs font-semibold text-left flex items-center justify-between transition-colors duration-150"
              >
                <span className="truncate">{t('header_seeAllResults', { query: trimmedInput })}</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E4E4E7]">
      {/* Thin Charcoal Top Utility Strip (inspired by reference header) */}
      <div className="bg-[#18181B] text-[#FAFAFA] text-[10px] sm:text-[11px]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-8 flex items-center justify-between gap-2">
          <p className="truncate font-medium min-w-0">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#F97316] mr-1.5 sm:mr-2 align-middle" />
            {t('store_topStrip')}
          </p>
          <div className="flex items-center gap-2 sm:gap-4 shrink-0 text-[#D4D4D8]">
            <Link to="/request-part" className="hover:text-[#F97316] transition-colors whitespace-nowrap">
              {t('header_requestPart')}
            </Link>
            <span className="text-[#3F3F46]">|</span>
            <Link to="/dashboard" className="hidden sm:inline hover:text-[#F97316] transition-colors whitespace-nowrap">
              {t('footer_trackOrders')}
            </Link>
            <Link to="/dashboard" className="sm:hidden hover:text-[#F97316] transition-colors whitespace-nowrap">
              {t('header_ordersShort')}
            </Link>
          </div>
        </div>
      </div>

      {/* Row 1: Brand, Pill Search, Action Controls */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-1.5 sm:gap-4">
        <Link to="/" className="flex items-center gap-1.5 sm:gap-2 shrink-0 group">
          <div className="relative w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#18181B] text-[#FAFAFA] flex items-center justify-center font-extrabold text-[11px] sm:text-sm tracking-tight overflow-hidden transition-transform duration-200 group-hover:scale-105">
            <span className="absolute -right-2 -top-2 w-5 h-5 bg-[#F97316] rotate-45" />
            <span className="relative z-10">PB</span>
          </div>
          <div className="leading-none">
            <span className="font-extrabold text-[13px] sm:text-lg tracking-tight text-[#18181B]">
              PART<span className="text-[#F97316]">BOOK</span>
            </span>
            <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#52525B]">
              {t('header_tagline')}
            </span>
          </div>
        </Link>

        {/* Desktop Search (md+) */}
        <div className="hidden md:block flex-1 max-w-2xl">{renderSearchBox(desktopSearchRef)}</div>

        {/* Right Actions */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Language Switcher */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen((o) => !o)}
              aria-label={t('common_language')}
              aria-expanded={langMenuOpen}
              title={t('common_language')}
              className="inline-flex items-center gap-0.5 sm:gap-1.5 h-8 sm:h-10 px-1.5 sm:px-3 rounded-full border border-[#E4E4E7] text-[10px] sm:text-xs font-semibold text-[#18181B] hover:border-[#F97316] hover:text-[#F97316] bg-[#FAFAFA] transition-all duration-150 active:scale-[0.97]"
            >
              <Globe className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="sm:hidden">{activeLang.shortLabel}</span>
              <span className="hidden sm:inline">{activeLang.nativeLabel}</span>
              <ChevronDown className={`w-2.5 h-2.5 sm:w-3 sm:h-3 transition-transform duration-200 ${langMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {langMenuOpen && (
              <div className="absolute right-0 top-12 w-44 bg-white border border-[#E4E4E7] rounded-2xl shadow-xl z-50 overflow-hidden pb-dropdown">
                <div className="px-3.5 py-2 bg-[#FAFAFA] border-b border-[#E4E4E7] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                  {t('common_language')}
                </div>
                {languages.map((lang) => {
                  const selected = language === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => {
                        setLanguage(lang.code);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between border-b border-[#E4E4E7] last:border-b-0 transition-colors ${
                        selected
                          ? 'bg-[#F97316] text-white font-semibold'
                          : 'bg-white text-[#18181B] hover:bg-[#FFF7ED]'
                      }`}
                    >
                      <span>{lang.nativeLabel}</span>
                      <span className={`text-[10px] uppercase ${selected ? 'text-orange-100' : 'text-[#52525B]'}`}>
                        {lang.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {onVehicleFilterChange && (
            <button
              type="button"
              onClick={() => setVehicleOpen((v) => !v)}
              title={t('header_vehicleTitle')}
              className={`inline-flex items-center gap-1.5 h-8 sm:h-10 px-1.5 sm:px-3 rounded-full border text-xs font-semibold transition-all duration-150 active:scale-[0.97] ${
                vehicleOpen || vehicleFilter?.make
                  ? 'border-[#F97316] bg-[#FFF7ED] text-[#F97316]'
                  : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] hover:border-[#F97316]'
              }`}
            >
              <Car className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden lg:inline">
                {vehicleFilter?.make
                  ? `${vehicleFilter.make} ${vehicleFilter.model || ''}`.trim()
                  : t('header_vehicleFit')}
              </span>
            </button>
          )}

          <Link
            to="/request-part"
            title={t('header_requestPartTitle')}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] text-xs font-semibold hover:border-[#F97316] hover:text-[#F97316] transition-all duration-150 active:scale-[0.97]"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t('header_requestPart')}</span>
          </Link>

          <Link
            to="/cart"
            className="relative inline-flex items-center gap-1 sm:gap-1.5 h-8 sm:h-10 px-1.5 sm:px-3 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] text-xs font-semibold hover:border-[#F97316] transition-all duration-150 active:scale-[0.97]"
          >
            <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="hidden sm:inline">{t('header_cart')}</span>
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] sm:min-w-[20px] sm:h-5 px-1 sm:px-1.5 rounded-full bg-[#F97316] text-white text-[10px] sm:text-[11px] font-bold">
              {itemCount}
            </span>
          </Link>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1 sm:gap-1.5 h-8 sm:h-10 px-2 sm:px-3.5 rounded-full bg-[#18181B] text-[#FAFAFA] text-xs font-semibold hover:bg-[#F97316] transition-all duration-150 active:scale-[0.97]"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline max-w-[100px] truncate">
                  {user.fullName.split(' ')[0]}
                </span>
                <ChevronDown className={`w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-200 ${accountMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 top-12 w-56 bg-white border border-[#E4E4E7] rounded-2xl shadow-xl z-50 overflow-hidden pb-dropdown">
                  <div className="px-3.5 py-3 border-b border-[#E4E4E7] bg-[#FAFAFA]">
                    <p className="text-xs font-bold text-[#18181B] truncate">{user.fullName}</p>
                    <p className="text-[11px] text-[#52525B] truncate">{user.email}</p>
                    <span
                      className={`inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        user.isVerified
                          ? 'bg-[#F97316] text-white'
                          : 'bg-[#18181B] text-[#FAFAFA]'
                      }`}
                    >
                      {user.isVerified ? t('header_otpVerified') : t('header_verificationPending')}
                    </span>
                  </div>
                  <Link
                    to="/dashboard"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-[#18181B] hover:bg-[#FFF7ED] hover:text-[#F97316] border-b border-[#E4E4E7] transition-colors"
                  >
                    <Package className="w-3.5 h-3.5" /> {t('header_ordersDashboard')}
                  </Link>
                  <Link
                    to="/request-part"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-[#18181B] hover:bg-[#FFF7ED] hover:text-[#F97316] border-b border-[#E4E4E7] transition-colors"
                  >
                    <Wrench className="w-3.5 h-3.5" /> {t('header_requestPartTitle')}
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      setAccountMenuOpen(false);
                      await logout();
                      navigate('/');
                    }}
                    className="w-full text-left flex items-center gap-2 px-3.5 py-2.5 text-xs text-[#18181B] hover:bg-[#FFF7ED] hover:text-[#F97316] transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" /> {t('common_signOut')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="h-8 sm:h-10 px-2.5 sm:px-4 rounded-full bg-[#18181B] text-[#FAFAFA] text-[10px] sm:text-xs font-semibold hover:bg-[#F97316] transition-all duration-150 active:scale-[0.97] whitespace-nowrap"
            >
              {t('common_signIn')}
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Full-Width Mobile Search Bar (< md) */}
      <div className="md:hidden px-3 pb-2.5">{renderSearchBox(mobileSearchRef)}</div>

      {/* Collapsible Vehicle Quick Compatibility Bar */}
      {vehicleOpen && onVehicleFilterChange && (
        <div className="bg-[#FAFAFA] border-t border-[#E4E4E7] pb-slide-down">
          <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <span className="col-span-2 text-[11px] font-bold uppercase tracking-wider text-[#F97316]">
              {t('header_vehCompatLabel')}
            </span>
            <input
              type="text"
              value={vehicleFilter.make || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, make: e.target.value })}
              placeholder={t('header_makePlaceholder')}
              className="h-9 px-3 rounded-full text-sm sm:text-xs border border-[#E4E4E7] bg-white focus:border-[#F97316] focus:outline-none sm:w-36"
            />
            <input
              type="text"
              value={vehicleFilter.model || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, model: e.target.value })}
              placeholder={t('header_modelPlaceholder')}
              className="h-9 px-3 rounded-full text-sm sm:text-xs border border-[#E4E4E7] bg-white focus:border-[#F97316] focus:outline-none sm:w-36"
            />
            <input
              type="number"
              value={vehicleFilter.year || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, year: e.target.value })}
              placeholder={t('header_yearPlaceholder')}
              className="h-9 px-3 rounded-full text-sm sm:text-xs border border-[#E4E4E7] bg-white focus:border-[#F97316] focus:outline-none sm:w-28"
            />
            <button
              type="button"
              onClick={() => {
                onVehicleFilterChange({ make: '', model: '', year: '' });
                setVehicleOpen(false);
              }}
              className="h-9 px-4 rounded-full text-xs font-semibold border border-[#18181B] bg-white text-[#18181B] hover:bg-[#18181B] hover:text-[#FAFAFA] transition-colors"
            >
              {t('common_clear')}
            </button>
          </div>
        </div>
      )}

      {/* Category Navigation Strip */}
      <nav className="border-t border-[#E4E4E7] bg-white overflow-x-auto no-scrollbar">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 flex items-center gap-1 h-11">
          {CATEGORIES.map((cat) => {
            const active =
              (cat === 'All Parts' && !selectedCategory) || selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  const target = cat === 'All Parts' ? '' : cat;
                  if (onSelectCategory) {
                    onSelectCategory(target);
                  } else {
                    navigate(target ? `/?category=${encodeURIComponent(target)}` : '/');
                  }
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all duration-150 ${
                  active
                    ? 'bg-[#18181B] font-bold text-[#FAFAFA]'
                    : 'text-[#52525B] font-medium hover:text-[#F97316] hover:bg-[#FFF7ED]'
                }`}
              >
                {tCategory(cat)}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
