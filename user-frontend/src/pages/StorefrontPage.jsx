import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { apiRequest } from '../api/client';
import FilterSidebar from '../components/FilterSidebar';
import Header from '../components/Header';
import ProductCard from '../components/ProductCard';
import { useLanguage } from '../context/LanguageContext';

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
  const { language, t } = useLanguage();
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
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

  return (
    <div className="min-h-screen bg-white">
      <Header
        searchQuery={filters.q}
        onSearchSubmit={(q) => handleFilterChange({ ...filters, q, page: 1 })}
        selectedCategory={filters.category}
        onSelectCategory={(category) => handleFilterChange({ ...filters, category, page: 1 })}
        vehicleFilter={{ make: filters.make, model: filters.model, year: filters.year }}
        onVehicleFilterChange={(veh) => handleFilterChange({ ...filters, ...veh, page: 1 })}
      />

      {/* Minimalistic Storefront Banner */}
      <section className="border-b border-[#E5E5E5] bg-[#F8F9FA] pb-page-enter">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#525252]">
              {t('store_badge')}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-black mt-1">
              {t('store_heroTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-[#525252] mt-1">
              {t('store_heroSubtitle')}
            </p>
          </div>
          <Link to="/request-part" className="pb-btn-secondary text-xs gap-2 shrink-0 self-start md:self-auto">
            <span>{t('store_cantFindCta')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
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
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E5E5E5]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileFilterOpen((o) => !o)}
                className="lg:hidden pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> {t('store_filters')}
              </button>
              <p className="text-xs text-[#525252]">
                {t('store_showingOf', { shown: products.length, total: pagination.total })}
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#525252]">{t('store_sortBy')}</span>
              <select
                value={filters.sort}
                onChange={(e) => handleFilterChange({ ...filters, sort: e.target.value, page: 1 })}
                className="border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs focus:border-black focus:outline-none"
              >
                <option value="newest">{t('store_sortNewest')}</option>
                <option value="price_asc">{t('store_sortPriceAsc')}</option>
                <option value="price_desc">{t('store_sortPriceDesc')}</option>
              </select>
            </div>
          </div>

          {/* Grid */}
          {loading ? (
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="border border-[#E5E5E5] h-72 sm:h-80 pb-skeleton" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-8 sm:p-12 text-center pb-tab-panel">
              <h2 className="text-base font-bold text-black">{t('store_noPartsTitle')}</h2>
              <p className="text-xs text-[#525252] mt-1 mb-5">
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
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 pb-stagger-grid">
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
                    className="pb-btn-secondary py-1.5 px-3 text-xs"
                  >
                    {t('store_previous')}
                  </button>
                  <span className="text-xs px-3">
                    {t('store_pageOf', { page: pagination.page, total: pagination.totalPages })}
                  </span>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => handleFilterChange({ ...filters, page: pagination.page + 1 })}
                    className="pb-btn-secondary py-1.5 px-3 text-xs"
                  >
                    {t('store_next')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
