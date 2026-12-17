import React from 'react';
import { SlidersHorizontal, X } from 'lucide-react';

export default function FilterSidebar({
  open,
  onClose,
  facets,
  filters,
  onChange,
  onReset
}) {
  const categories = facets?.categories || [];
  const brands = facets?.brands || [];
  const makes = facets?.vehicleMakes || [];

  return (
    <aside
      className={`${
        open ? 'block' : 'hidden lg:block'
      } w-full lg:w-64 shrink-0 border border-[#E5E5E5] bg-white self-start`}
    >
      <div className="px-4 py-3 border-b border-[#E5E5E5] bg-[#F8F9FA] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4" />
          <span className="text-xs font-bold uppercase tracking-wider">Filter Catalog</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] font-medium underline text-[#525252] hover:text-black"
          >
            Reset
          </button>
          <button type="button" onClick={onClose} className="lg:hidden">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5 text-xs">
        {/* Category */}
        <div>
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252] mb-2">
            Part Category
          </label>
          <select
            value={filters.category}
            onChange={(e) => onChange({ ...filters, category: e.target.value, page: 1 })}
            className="pb-input text-xs py-1.5"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Brand */}
        <div>
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252] mb-2">
            Manufacturer / Brand
          </label>
          <select
            value={filters.brand}
            onChange={(e) => onChange({ ...filters, brand: e.target.value, page: 1 })}
            className="pb-input text-xs py-1.5"
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {/* Vehicle Make / Model */}
        <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252]">
            Vehicle Make &amp; Model
          </label>
          <select
            value={filters.make}
            onChange={(e) => onChange({ ...filters, make: e.target.value, page: 1 })}
            className="pb-input text-xs py-1.5"
          >
            <option value="">Any Make</option>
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
            placeholder="Model (e.g. Creta, City)"
            className="pb-input text-xs py-1.5"
          />
          <input
            type="number"
            value={filters.year}
            onChange={(e) => onChange({ ...filters, year: e.target.value, page: 1 })}
            placeholder="Year (e.g. 2021)"
            className="pb-input text-xs py-1.5"
          />
        </div>

        {/* Price Range */}
        <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252]">
            Price Range (INR)
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="0"
              value={filters.minPrice}
              onChange={(e) => onChange({ ...filters, minPrice: e.target.value, page: 1 })}
              placeholder="Min"
              className="pb-input text-xs py-1.5"
            />
            <input
              type="number"
              min="0"
              value={filters.maxPrice}
              onChange={(e) => onChange({ ...filters, maxPrice: e.target.value, page: 1 })}
              placeholder="Max"
              className="pb-input text-xs py-1.5"
            />
          </div>
        </div>

        {/* Stock Availability */}
        <div className="space-y-1.5 pt-2 border-t border-[#E5E5E5]">
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252] mb-1">
            Stock Availability
          </label>
          {[
            { value: 'all', label: 'All Stock Levels' },
            { value: 'in_stock', label: 'In Stock (5+ units)' },
            { value: 'low_stock', label: 'Low Stock (< 5 units)' },
            { value: 'out_of_stock', label: 'Out of Stock' }
          ].map((opt) => (
            <label key={opt.value} className="flex items-center gap-2 cursor-pointer py-0.5">
              <input
                type="radio"
                name="stockStatus"
                checked={filters.stockStatus === opt.value}
                onChange={() => onChange({ ...filters, stockStatus: opt.value, page: 1 })}
                className="accent-black"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>
    </aside>
  );
}
