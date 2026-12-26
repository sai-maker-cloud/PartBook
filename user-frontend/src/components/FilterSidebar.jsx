import React from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const DEFAULT_CATEGORIES = [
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

export default function FilterSidebar({
  open,
  onClose,
  facets,
  filters,
  onChange,
  onReset
}) {
  const { t, tCategory } = useLanguage();
  const categories = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...(facets?.categories || [])])
  ).sort();
  const brands = facets?.brands || [];
  const makes = facets?.vehicleMakes || [];

  const filterBody = (
    <div className="bg-white border border-[#E4E4E7] lg:rounded-2xl overflow-hidden h-full lg:h-auto flex flex-col shadow-sm">
      <div className="px-4 py-3.5 border-b border-[#E4E4E7] bg-[#18181B] text-[#FAFAFA] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#F97316]" />
          <span className="text-xs font-bold uppercase tracking-wider">{t('filter_title')}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] font-semibold text-[#F97316] hover:text-[#FB923C] transition-colors"
          >
            {t('common_reset')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden p-1 text-[#FAFAFA] hover:text-[#F97316]"
            aria-label="Close filters"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5 text-xs overflow-y-auto flex-1">
        <div>
          <label className="block font-bold uppercase tracking-wider text-[11px] text-[#52525B] mb-2">
            {t('filter_category')}
          </label>
          <select
            value={filters.category}
            onChange={(e) => onChange({ ...filters, category: e.target.value, page: 1 })}
            className="pb-input text-sm sm:text-xs py-2"
          >
            <option value="">{t('filter_allCategories')}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {tCategory(cat)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-bold uppercase tracking-wider text-[11px] text-[#52525B] mb-2">
            {t('filter_brand')}
          </label>
          <select
            value={filters.brand}
            onChange={(e) => onChange({ ...filters, brand: e.target.value, page: 1 })}
            className="pb-input text-sm sm:text-xs py-2"
          >
            <option value="">{t('filter_allBrands')}</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2 pt-3 border-t border-[#E4E4E7]">
          <label className="block font-bold uppercase tracking-wider text-[11px] text-[#52525B]">
            {t('filter_vehicleSection')}
          </label>
          <select
            value={filters.make}
            onChange={(e) => onChange({ ...filters, make: e.target.value, page: 1 })}
            className="pb-input text-sm sm:text-xs py-2"
          >
            <option value="">{t('filter_anyMake')}</option>
            {makes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={filters.model}
            onChange={(e) => onChange({ ...filters, model: e.target.value, page: 1 })}
            placeholder={t('filter_modelPlaceholder')}
            className="pb-input text-sm sm:text-xs py-2"
          />
          <input
            type="number"
            value={filters.year}
            onChange={(e) => onChange({ ...filters, year: e.target.value, page: 1 })}
            placeholder={t('filter_yearPlaceholder')}
            className="pb-input text-sm sm:text-xs py-2"
          />
        </div>

        <div className="space-y-2 pt-3 border-t border-[#E4E4E7]">
          <label className="block font-bold uppercase tracking-wider text-[11px] text-[#52525B]">
            {t('filter_priceRange')}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="0"
              value={filters.minPrice}
              onChange={(e) => onChange({ ...filters, minPrice: e.target.value, page: 1 })}
              placeholder={t('filter_min')}
              className="pb-input text-sm sm:text-xs py-2"
            />
            <input
              type="number"
              min="0"
              value={filters.maxPrice}
              onChange={(e) => onChange({ ...filters, maxPrice: e.target.value, page: 1 })}
              placeholder={t('filter_max')}
              className="pb-input text-sm sm:text-xs py-2"
            />
          </div>
        </div>

        <div className="space-y-1.5 pt-3 border-t border-[#E4E4E7]">
          <label className="block font-bold uppercase tracking-wider text-[11px] text-[#52525B] mb-1">
            {t('filter_stockAvailability')}
          </label>
          {[
            { value: 'all', label: t('filter_stockAll') },
            { value: 'in_stock', label: t('filter_stockIn') },
            { value: 'low_stock', label: t('filter_stockLow') },
            { value: 'out_of_stock', label: t('filter_stockOut') }
          ].map((opt) => (
            <label
              key={opt.value}
              className="flex items-center gap-2.5 cursor-pointer py-1 text-[#18181B] hover:text-[#F97316] transition-colors"
            >
              <input
                type="radio"
                name="stockStatus"
                checked={filters.stockStatus === opt.value}
                onChange={() => onChange({ ...filters, stockStatus: opt.value, page: 1 })}
                className="accent-[#F97316] w-4 h-4"
              />
              <span className={filters.stockStatus === opt.value ? 'font-semibold' : ''}>
                {opt.label}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="p-3 border-t border-[#E4E4E7] bg-[#FAFAFA] lg:hidden">
        <button type="button" onClick={onClose} className="w-full pb-btn-primary text-xs">
          {t('filter_showResults')}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 self-start lg:sticky lg:top-[140px]">
        {filterBody}
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#18181B]/60 pb-modal-backdrop" onClick={onClose} />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-white shadow-2xl pb-drawer-left">
            {filterBody}
          </aside>
        </div>
      )}
    </>
  );
}
