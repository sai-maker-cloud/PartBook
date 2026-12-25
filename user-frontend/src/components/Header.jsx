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
          <mark key={idx} className="bg-black text-white px-0.5 font-semibold">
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
      <form onSubmit={handleSubmit} className="flex relative">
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
          className="w-full h-10 pl-3.5 pr-9 text-base sm:text-sm border border-[#E5E5E5] focus:border-black focus:outline-none bg-[#F8F9FA] focus:bg-white"
        />
        {inputVal.length > 0 && (
          <button
            type="button"
            aria-label={t('header_clearSearch')}
            onClick={() => executeSearch('')}
            className="absolute right-12 top-0 h-10 px-2 flex items-center text-[#525252] hover:text-black"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="submit"
          aria-label={t('header_searchAria')}
          className="h-10 px-3.5 sm:px-4 bg-black text-white flex items-center justify-center hover:bg-[#1A1A1A] shrink-0"
        >
          <Search className="w-4 h-4" />
        </button>
      </form>

      {dropdownVisible && (
        <div className="absolute left-0 right-0 top-11 bg-white border border-black shadow-xl z-50 max-h-[70vh] overflow-y-auto pb-dropdown">
          {searchLoading && suggestions.length === 0 && querySuggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-[#525252]">
              {t('header_searchingParts', { query: trimmedInput })}
            </div>
          ) : flatDropdownItems.length === 0 ? (
            <div className="p-4 text-xs space-y-2">
              <p className="font-medium text-black">
                {t('header_noSearchMatch', { query: trimmedInput })}
              </p>
              <Link
                to="/request-part"
                onClick={() => setShowSuggestions(false)}
                className="inline-flex items-center gap-1 underline font-semibold text-black"
              >
                {t('header_requestUnavailableLink')} <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {querySuggestions.length > 0 && (
                <div className="border-b border-[#E5E5E5]">
                  <div className="px-3.5 py-1.5 bg-[#F8F9FA] text-[10px] font-bold uppercase tracking-wider text-[#525252]">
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
                        className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between border-t border-[#E5E5E5] first:border-t-0 ${
                          isActive ? 'bg-[#F8F9FA]' : 'hover:bg-[#F8F9FA]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-black min-w-0">
                          <Search className="w-3.5 h-3.5 text-[#525252] shrink-0" />
                          <span className="truncate">
                            <HighlightMatch text={qs.label} query={trimmedInput} />
                          </span>
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-[#525252] border border-[#E5E5E5] px-1.5 py-0.5 shrink-0 ml-2">
                          {qs.type}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {suggestions.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 bg-[#F8F9FA] text-[10px] font-bold uppercase tracking-wider text-[#525252] border-b border-[#E5E5E5]">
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
                        className={`w-full text-left px-3.5 py-2.5 border-b border-[#E5E5E5] last:border-b-0 flex items-center justify-between gap-2.5 ${
                          isActive ? 'bg-[#F8F9FA]' : 'hover:bg-[#F8F9FA]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={
                              item.thumbnail ||
                              'https://placehold.co/80x80/F8F9FA/1A1A1A?text=PB'
                            }
                            alt=""
                            className="w-10 h-10 object-cover border border-[#E5E5E5] bg-[#F8F9FA] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-medium text-black truncate">
                              <HighlightMatch text={localizedItem.name} query={trimmedInput} />
                            </p>
                            <p className="text-[11px] sm:text-xs text-[#525252] truncate">
                              <HighlightMatch text={item.brand} query={trimmedInput} /> &bull; {t('common_partNo')}:{' '}
                              <HighlightMatch
                                text={item.partNumber || item.oemNumber || item.sku}
                                query={trimmedInput}
                              />
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs sm:text-sm font-semibold text-black">
                            &#8377;{Number(item.price).toFixed(0)}
                          </p>
                          <p className="text-[10px] sm:text-[11px] text-[#525252]">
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
                className="w-full px-3.5 py-2.5 bg-[#F8F9FA] hover:bg-black hover:text-white text-xs font-semibold text-left border-t border-black flex items-center justify-between transition-colors"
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
    <header className="sticky top-0 z-40 bg-white border-b border-[#E5E5E5]">
      {/* Row 1: Brand, Desktop Search, Action Controls */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <Link to="/" className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 bg-black text-white flex items-center justify-center font-bold text-sm tracking-tight">
            PB
          </div>
          <div className="leading-none">
            <span className="font-bold text-base sm:text-lg tracking-tight text-black">
              PARTBOOK
            </span>
            <span className="hidden sm:block text-[10px] uppercase tracking-[0.18em] text-[#525252]">
              {t('header_tagline')}
            </span>
          </div>
        </Link>

        {/* Desktop Search (md+) */}
        <div className="hidden md:block flex-1 max-w-2xl">{renderSearchBox(desktopSearchRef)}</div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Language Switcher */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen((o) => !o)}
              aria-label={t('common_language')}
              aria-expanded={langMenuOpen}
              title={t('common_language')}
              className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 border border-[#E5E5E5] text-xs font-medium hover:border-black bg-white transition-all duration-150 active:scale-[0.97]"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{activeLang.shortLabel}</span>
              <span className="hidden sm:inline">{activeLang.nativeLabel}</span>
              <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${langMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {langMenuOpen && (
              <div className="absolute right-0 top-11 w-44 bg-white border border-black shadow-lg z-50 pb-dropdown">
                <div className="px-3 py-1.5 bg-[#F8F9FA] border-b border-[#E5E5E5] text-[10px] font-bold uppercase tracking-wider text-[#525252]">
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
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between border-b border-[#E5E5E5] last:border-b-0 ${
                        selected
                          ? 'bg-black text-white font-semibold'
                          : 'bg-white text-black hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <span>{lang.nativeLabel}</span>
                      <span className={`text-[10px] uppercase ${selected ? 'text-[#E5E5E5]' : 'text-[#525252]'}`}>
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
              className={`inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 border text-xs font-medium transition-colors ${
                vehicleOpen || vehicleFilter?.make
                  ? 'border-black bg-[#F8F9FA]'
                  : 'border-[#E5E5E5] hover:border-black'
              }`}
            >
              <Car className="w-4 h-4" />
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
            className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 border border-[#E5E5E5] text-xs font-medium hover:border-black transition-all duration-150 active:scale-[0.97]"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('header_requestPart')}</span>
          </Link>

          <Link
            to="/cart"
            className="relative inline-flex items-center gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 border border-[#E5E5E5] text-xs font-medium hover:border-black transition-all duration-150 active:scale-[0.97]"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="hidden sm:inline">{t('header_cart')}</span>
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-black text-white text-[11px] font-semibold">
              {itemCount}
            </span>
          </Link>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1 sm:gap-1.5 h-9 sm:h-10 px-2.5 sm:px-3 border border-black bg-black text-white text-xs font-medium"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {user.fullName.split(' ')[0]}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${accountMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 top-11 w-56 bg-white border border-black shadow-lg z-50 pb-dropdown">
                  <div className="px-3.5 py-2.5 border-b border-[#E5E5E5] bg-[#F8F9FA]">
                    <p className="text-xs font-semibold truncate">{user.fullName}</p>
                    <p className="text-[11px] text-[#525252] truncate">{user.email}</p>
                    <span
                      className={`inline-block mt-1 px-1.5 py-0.5 text-[10px] font-semibold uppercase border ${
                        user.isVerified
                          ? 'bg-black text-white border-black'
                          : 'bg-white text-black border-black'
                      }`}
                    >
                      {user.isVerified ? t('header_otpVerified') : t('header_verificationPending')}
                    </span>
                  </div>
                  <Link
                    to="/dashboard"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-[#F8F9FA] border-b border-[#E5E5E5]"
                  >
                    <Package className="w-3.5 h-3.5" /> {t('header_ordersDashboard')}
                  </Link>
                  <Link
                    to="/request-part"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-[#F8F9FA] border-b border-[#E5E5E5]"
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
                    className="w-full text-left flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-[#F8F9FA]"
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
              className="h-9 sm:h-10 px-3 sm:px-4 bg-black text-white text-xs font-semibold hover:bg-[#1A1A1A]"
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
        <div className="bg-[#F8F9FA] border-t border-[#E5E5E5] pb-slide-down">
          <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <span className="col-span-2 text-[11px] font-semibold uppercase tracking-wider text-[#525252]">
              {t('header_vehCompatLabel')}
            </span>
            <input
              type="text"
              value={vehicleFilter.make || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, make: e.target.value })}
              placeholder={t('header_makePlaceholder')}
              className="h-9 px-2.5 text-sm sm:text-xs border border-[#E5E5E5] bg-white focus:border-black focus:outline-none sm:w-36"
            />
            <input
              type="text"
              value={vehicleFilter.model || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, model: e.target.value })}
              placeholder={t('header_modelPlaceholder')}
              className="h-9 px-2.5 text-sm sm:text-xs border border-[#E5E5E5] bg-white focus:border-black focus:outline-none sm:w-36"
            />
            <input
              type="number"
              value={vehicleFilter.year || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, year: e.target.value })}
              placeholder={t('header_yearPlaceholder')}
              className="h-9 px-2.5 text-sm sm:text-xs border border-[#E5E5E5] bg-white focus:border-black focus:outline-none sm:w-28"
            />
            <button
              type="button"
              onClick={() => {
                onVehicleFilterChange({ make: '', model: '', year: '' });
                setVehicleOpen(false);
              }}
              className="h-9 px-3 text-xs border border-[#E5E5E5] bg-white hover:border-black"
            >
              {t('common_clear')}
            </button>
          </div>
        </div>
      )}

      {/* Category Navigation Strip */}
      <nav className="border-t border-[#E5E5E5] bg-white overflow-x-auto no-scrollbar">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 flex items-center gap-1 h-10">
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
                className={`px-3 py-1.5 text-xs whitespace-nowrap transition-colors border-b-2 ${
                  active
                    ? 'border-black font-semibold text-black'
                    : 'border-transparent text-[#525252] hover:text-black'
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
