import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Cog,
  Disc,
  FileCheck2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench
} from 'lucide-react';
import { apiRequest } from '../api/client';
import FilterSidebar from '../components/FilterSidebar';
import Header from '../components/Header';
import ProductCard from '../components/ProductCard';
import { useLanguage, useLocalizedProduct } from '../context/LanguageContext';

const INITIAL_FILTERS = {
  q: '',
  category: '',
  brand: '',
  make: '',
  model: '',
  year: '',
  minPrice: '',
  maxPrice: '',
  stockStatus: 'all',
  sort: 'newest',
  page: 1
};

const SPOTLIGHT_CATEGORIES = [
  {
    key: 'Wheels & Alloys',
    descKey: 'store_catWheelsDesc',
    icon: Sparkles,
    tint: 'bg-[#FFF7ED]'
  },
  {
    key: 'Braking System',
    descKey: 'store_catBrakesDesc',
    icon: Disc,
    tint: 'bg-[#F4F4F5]'
  },
  {
    key: 'Engine & Drivetrain',
    descKey: 'store_catEngineDesc',
    icon: Cog,
    tint: 'bg-[#FFF7ED]'
  }
];

function HeroFeaturedPart({ product, pool, activeIndex, onSelectIndex, onPauseChange, t }) {
  const localized = useLocalizedProduct(product);
  const imgUrl =
    product?.images?.find((i) => i.isPrimary)?.url ||
    product?.images?.[0]?.url ||
    '';

  if (!product) {
    return (
      <div className="bg-white/95 border border-[#E4E4E7] rounded-2xl p-5 shadow-lg space-y-3 w-full max-w-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] text-[#F97316] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#18181B]">{t('store_trustStock')}</p>
            <p className="text-[11px] text-[#52525B]">{t('stock_in')}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#18181B] text-[#F97316] flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#18181B]">{t('store_trustGst')}</p>
            <p className="text-[11px] text-[#52525B]">{t('common_gst')}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] text-[#F97316] flex items-center justify-center shrink-0">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#18181B]">{t('store_trustFit')}</p>
            <p className="text-[11px] text-[#52525B]">{t('header_vehicleTitle')}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex flex-col items-center text-center w-full max-w-xs"
      onMouseEnter={() => onPauseChange(true)}
      onMouseLeave={() => onPauseChange(false)}
      onFocus={() => onPauseChange(true)}
      onBlur={() => onPauseChange(false)}
    >
      <Link
        key={product._id}
        to={`/parts/${product._id}`}
        className="group flex flex-col items-center w-full pb-modal-panel"
      >
        <div className="relative w-48 h-48 sm:w-56 sm:h-56 lg:w-64 lg:h-64 pb-float-gentle">
          <div className="w-full h-full rounded-3xl overflow-hidden bg-white border-4 border-white shadow-[0_24px_48px_-16px_rgba(24,24,27,0.35)]">
            {imgUrl ? (
              <img
                src={imgUrl}
                alt={localized.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-[#FAFAFA] text-[#18181B] font-extrabold text-xl">
                PB
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 bg-white border border-[#E4E4E7] rounded-2xl px-4 py-3 shadow-md w-full group-hover:border-[#F97316] transition-colors">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F97316]">
            {t('store_featuredPart')}
          </p>
          <p className="text-xs font-bold text-[#18181B] mt-0.5 line-clamp-1">{localized.name}</p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-lg font-extrabold text-[#18181B]">
              &#8377;{Number(product.price).toLocaleString('en-IN')}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F97316] group-hover:translate-x-0.5 transition-transform">
              {t('store_viewPart')} <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      </Link>

      {pool.length > 1 && (
        <div
          className="mt-3 flex items-center justify-center gap-1.5"
          role="tablist"
          aria-label={t('store_featuredPart')}
        >
          {pool.slice(0, 8).map((item, idx) => {
            const isCurrent = idx === activeIndex % pool.length;
            return (
              <button
                key={item._id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={item.name}
                onClick={() => onSelectIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  isCurrent
                    ? 'w-6 bg-[#F97316]'
                    : 'w-2 bg-[#D4D4D8] hover:bg-[#18181B]'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function StorefrontPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    ...INITIAL_FILTERS,
    q: searchParams.get('q') || '',
    category: searchParams.get('category') || '',
    make: searchParams.get('make') || '',
    model: searchParams.get('model') || '',
    year: searchParams.get('year') || ''
  }));
  const [products, setProducts] = useState([]);
  const [facets, setFacets] = useState({ categories: [], brands: [], vehicleMakes: [] });
  const { language, t, tCategory } = useLanguage();
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const heroInitializedRef = useRef(false);
  const prevLangRef = useRef(language);
  const fetchControllerRef = useRef(null);

  const fetchProducts = useCallback(async () => {
    const langOnlyChanged = prevLangRef.current !== language;
    prevLangRef.current = language;

    if (fetchControllerRef.current) {
      fetchControllerRef.current.abort();
    }
    const controller = new AbortController();
    fetchControllerRef.current = controller;

    if (!langOnlyChanged) {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined && !(k === 'stockStatus' && v === 'all')) {
          params.set(k, String(v));
        }
      });
      params.set('lang', language || 'en');
      const res = await apiRequest(`/products?${params.toString()}`, {
        signal: controller.signal
      });
      if (controller.signal.aborted) return;
      setProducts(res.items || []);
      setFacets(res.facets || { categories: [], brands: [], vehicleMakes: [] });
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      if (!langOnlyChanged) {
        setProducts([]);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [filters, language]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleFilterChange = (next) => {
    setFilters(next);
    const nextParams = new URLSearchParams();
    if (next.q) nextParams.set('q', next.q);
    if (next.category) nextParams.set('category', next.category);
    if (next.make) nextParams.set('make', next.make);
    if (next.model) nextParams.set('model', next.model);
    if (next.year) nextParams.set('year', String(next.year));
    setSearchParams(nextParams, { replace: true });
  };

  const scrollToCatalog = () => {
    const el = document.getElementById('catalog-grid');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const jumpToCategory = (categoryKey) => {
    handleFilterChange({ ...filters, category: categoryKey, page: 1 });
    scrollToCatalog();
  };

  const showHero = !filters.q && !filters.category && !filters.make && filters.page === 1;

  // Build pool of available/listed parts (prefer in-stock items that have photos)
  const heroPool = (() => {
    const inStock = products.filter((p) => Number(p.stock) > 0);
    const base = inStock.length > 0 ? inStock : products;
    const withImages = base.filter((p) => p.images?.length > 0 && p.images[0]?.url);
    return withImages.length > 0 ? withImages : base;
  })();

  useEffect(() => {
    if (heroPool.length === 0) {
      setHeroIndex(0);
      heroInitializedRef.current = false;
      return;
    }
    if (!heroInitializedRef.current) {
      setHeroIndex(Math.floor(Math.random() * heroPool.length));
      heroInitializedRef.current = true;
    } else if (heroIndex >= heroPool.length) {
      setHeroIndex(0);
    }
  }, [heroPool.length, heroIndex]);

  useEffect(() => {
    if (!showHero || heroPaused || heroPool.length <= 1) {
      return undefined;
    }
    const timer = setInterval(() => {
      setHeroIndex((prev) => {
        if (heroPool.length <= 1) return 0;
        let next = Math.floor(Math.random() * (heroPool.length - 1));
        if (next >= prev) next += 1;
        return next;
      });
    }, 4500);
    return () => clearInterval(timer);
  }, [showHero, heroPaused, heroPool.length]);

  const safeHeroIndex = heroPool.length > 0 ? heroIndex % heroPool.length : 0;
  const featuredProduct = heroPool[safeHeroIndex] || null;

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <Header
        searchQuery={filters.q}
        onSearchSubmit={(q) => handleFilterChange({ ...filters, q, page: 1 })}
        selectedCategory={filters.category}
        onSelectCategory={(category) => handleFilterChange({ ...filters, category, page: 1 })}
        vehicleFilter={{ make: filters.make, model: filters.model, year: filters.year }}
        onVehicleFilterChange={(veh) => handleFilterChange({ ...filters, ...veh, page: 1 })}
      />

      {/* Signature Diagonal Orange + Charcoal + Off-White Hero Banner (Same geometry on Mobile & PC) */}
      {showHero && (
        <section className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-3 sm:pt-6 pb-page-enter">
          <div className="relative overflow-hidden rounded-3xl bg-[#FAFAFA] border border-[#E4E4E7] shadow-sm md:min-h-[340px] lg:min-h-[410px] grid grid-cols-1 md:grid-cols-12">
            {/* Desktop diagonal orange slab */}
            <div className="hidden md:block absolute inset-y-0 left-0 w-[68%] bg-[#F97316] pb-hero-slant pb-diag-reveal" />
            <div className="hidden md:block absolute inset-y-0 left-0 w-[44%] bg-[#EA580C]/45 pb-hero-slant-inner pointer-events-none" />

            {/* Subtle vertical display watermark matching reference on both mobile & PC */}
            <span
              aria-hidden="true"
              className="hidden lg:block pb-vertical-label absolute left-5 top-1/2 -translate-y-1/2 text-white/15 font-black text-3xl xl:text-4xl leading-none tracking-[0.18em] uppercase select-none pointer-events-none z-10"
            >
              PARTBOOK
            </span>

            {/* Left / Top Headline & CTAs with matching diagonal orange slice on mobile */}
            <div className="relative z-10 md:col-span-7 flex flex-col justify-center px-5 pt-7 pb-14 sm:px-10 md:py-8 lg:pl-24 lg:pr-10 text-white">
              {/* Mobile diagonal orange slab so mobile mirrors PC's angled orange + #FAFAFA contrast */}
              <div className="md:hidden absolute inset-0 bg-[#F97316] pb-hero-slant-mobile pointer-events-none" />
              <div className="md:hidden absolute inset-0 bg-[#EA580C]/40 pb-hero-slant-inner-mobile pointer-events-none" />
              <span
                aria-hidden="true"
                className="md:hidden pb-vertical-label absolute right-2 top-6 text-white/15 font-black text-xl leading-none tracking-[0.2em] uppercase select-none pointer-events-none"
              >
                PARTBOOK
              </span>

              <div className="relative z-10">
                <span className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-[#18181B]/25 border border-white/25 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] sm:tracking-[0.18em] backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  {t('store_badge')}
                </span>
                <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.1] mt-3 sm:mt-4 pr-5 md:pr-0">
                  {t('store_heroTitle')}
                </h1>
                <p className="text-xs sm:text-sm lg:text-base text-orange-50/95 mt-2.5 sm:mt-3 max-w-xl leading-relaxed">
                  {t('store_heroSubtitle')}
                </p>

                <div className="mt-5 sm:mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={scrollToCatalog}
                    className="inline-flex items-center gap-2 rounded-full bg-white text-[#18181B] px-5 sm:px-6 py-2 sm:py-2.5 text-xs sm:text-sm font-bold border border-white hover:bg-[#18181B] hover:text-white hover:border-[#18181B] transition-all duration-200 hover:-translate-y-[1px] active:scale-[0.97] shadow-lg"
                  >
                    <span>{t('store_browseCatalog')}</span>
                    <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </button>
                  <Link
                    to="/request-part"
                    className="inline-flex items-center gap-2 rounded-full bg-[#18181B] text-[#FAFAFA] px-4 sm:px-5 py-2 sm:py-2.5 text-[11px] sm:text-sm font-semibold border border-[#18181B] hover:bg-white hover:text-[#18181B] hover:border-white transition-all duration-200 hover:-translate-y-[1px] active:scale-[0.97]"
                  >
                    <span>{t('store_cantFindCta')}</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Right / Bottom Featured Product sitting cleanly on #FAFAFA contrast zone */}
            <div className="relative z-10 md:col-span-5 flex items-center justify-center px-5 -mt-6 pb-6 sm:px-6 md:mt-0 md:py-8 lg:pr-12">
              <HeroFeaturedPart
                product={featuredProduct}
                pool={heroPool}
                activeIndex={safeHeroIndex}
                onSelectIndex={setHeroIndex}
                onPauseChange={setHeroPaused}
                t={t}
              />
            </div>
          </div>

          {/* 3-Column Quick Category Spotlight Cards (inspired by MEN / WOMEN / KIDS row) */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4 pb-stagger-grid">
            {SPOTLIGHT_CATEGORIES.map(({ key, descKey, icon: Icon, tint }) => {
              const catMatch = products.find((p) => p.category === key);
              const catImg =
                catMatch?.images?.find((i) => i.isPrimary)?.url ||
                catMatch?.images?.[0]?.url ||
                '';

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => jumpToCategory(key)}
                  className="group relative overflow-hidden rounded-2xl bg-white border border-[#E4E4E7] hover:border-[#F97316] p-4 sm:p-5 text-left flex items-center justify-between gap-3 sm:gap-4 pb-card-hover min-h-[124px] sm:min-h-[140px]"
                >
                  {/* Diagonal accent background */}
                  <div
                    className={`absolute inset-y-0 right-0 w-[52%] ${tint} pb-cat-slant pointer-events-none transition-transform duration-300 group-hover:scale-105`}
                  />

                  <div className="relative z-10 flex-1 min-w-0">
                    <h2 className="text-lg font-black uppercase tracking-tight text-[#18181B]">
                      {tCategory(key)}
                    </h2>
                    <p className="text-xs text-[#52525B] mt-1 leading-snug max-w-[190px]">
                      {t(descKey)}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#F97316] group-hover:bg-[#18181B] text-white px-4 py-1.5 text-[11px] font-bold transition-colors duration-200">
                      <span>{t('store_shopCategory')}</span>
                      <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  </div>

                  <div className="relative z-10 w-24 h-24 shrink-0 flex items-center justify-center">
                    {catImg ? (
                      <img
                        src={catImg}
                        alt={tCategory(key)}
                        className="w-full h-full object-cover rounded-xl border border-white shadow-md group-hover:scale-105 group-hover:-rotate-2 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-[#18181B] text-[#F97316] flex items-center justify-center shadow-md group-hover:bg-[#F97316] group-hover:text-white group-hover:rotate-6 transition-all duration-300">
                        <Icon className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Catalog Section */}
      <section id="catalog-grid" className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-8 pb-4">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="w-1.5 h-7 rounded-full bg-[#F97316]" />
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#18181B]">
              {filters.category ? tCategory(filters.category) : t('store_catalogHeading')}
            </h2>
          </div>
          {filters.category && (
            <button
              type="button"
              onClick={() => handleFilterChange({ ...filters, category: '', page: 1 })}
              className="text-xs font-bold text-[#F97316] hover:text-[#EA580C] inline-flex items-center gap-1 transition-colors"
            >
              {t('store_exploreAll')} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          <FilterSidebar
            open={mobileFilterOpen}
            onClose={() => setMobileFilterOpen(false)}
            facets={facets}
            filters={filters}
            onChange={handleFilterChange}
            onReset={() => handleFilterChange(INITIAL_FILTERS)}
          />

          <div className="flex-1 min-w-0">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E4E4E7] rounded-2xl px-4 py-3 mb-5 shadow-sm">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen((o) => !o)}
                  className="lg:hidden pb-btn-secondary py-1.5 px-3.5 text-xs gap-1.5 min-h-[34px]"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> {t('store_filters')}
                </button>
                <p className="text-xs font-medium text-[#52525B]">
                  {t('store_showingOf', { shown: products.length, total: pagination.total })}
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#52525B] font-medium">{t('store_sortBy')}</span>
                <select
                  value={filters.sort}
                  onChange={(e) => handleFilterChange({ ...filters, sort: e.target.value, page: 1 })}
                  className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-semibold text-[#18181B] focus:border-[#F97316] focus:outline-none transition-colors"
                >
                  <option value="newest">{t('store_sortNewest')}</option>
                  <option value="price_asc">{t('store_sortPriceAsc')}</option>
                  <option value="price_desc">{t('store_sortPriceDesc')}</option>
                </select>
              </div>
            </div>

            {/* Grid */}
            {loading ? (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="border border-[#E4E4E7] rounded-2xl h-64 sm:h-80 pb-skeleton" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="border border-[#E4E4E7] rounded-3xl bg-white p-10 sm:p-14 text-center pb-tab-panel shadow-sm">
                <h2 className="text-lg font-extrabold text-[#18181B]">{t('store_noPartsTitle')}</h2>
                <p className="text-xs sm:text-sm text-[#52525B] mt-1.5 mb-6 max-w-md mx-auto">
                  {t('store_noPartsDesc')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleFilterChange(INITIAL_FILTERS)}
                    className="pb-btn-secondary text-xs"
                  >
                    {t('store_clearAllFilters')}
                  </button>
                  <Link to="/request-part" className="pb-btn-primary text-xs">
                    {t('footer_requestUnavailable')}
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4 pb-stagger-grid">
                  {products.map((product) => (
                    <ProductCard key={product._id} product={product} />
                  ))}
                </div>

                {pagination.totalPages > 1 && (
                  <div className="mt-8 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={pagination.page <= 1}
                      onClick={() => handleFilterChange({ ...filters, page: pagination.page - 1 })}
                      className="pb-btn-secondary py-1.5 px-4 text-xs min-h-[36px]"
                    >
                      {t('store_previous')}
                    </button>
                    <span className="text-xs font-semibold text-[#52525B] px-3">
                      {t('store_pageOf', { page: pagination.page, total: pagination.totalPages })}
                    </span>
                    <button
                      type="button"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => handleFilterChange({ ...filters, page: pagination.page + 1 })}
                      className="pb-btn-secondary py-1.5 px-4 text-xs min-h-[36px]"
                    >
                      {t('store_next')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
