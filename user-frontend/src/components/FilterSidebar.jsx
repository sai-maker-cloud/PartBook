import React from 'react';
import { SlidersHorizontal, X } from 'lucide-react';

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
  const categories = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...(facets?.categories || [])])
  ).sort();
  const brands = facets?.brands || [];
  const makes = facets?.vehicleMakes || [];

  const filterBody = (
    <div className="bg-white border border-[#E5E5E5] h-full lg:h-auto flex flex-col">
      <div className="px-4 py-3 border-b border-[#E5E5E5] bg-[#F8F9FA] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4" />
          <span className="text-xs font-bold uppercase tracking-wider">Filter Catalog</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] font-medium underline text-[#525252] hover:text-black"
          >
            Reset
          </button>
          <button type="button" onClick={onClose} className="lg:hidden p-1" aria-label="Close filters">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5 text-xs overflow-y-auto flex-1">
        <div>
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252] mb-2">
            Part Category
          </label>
          <select
            value={filters.category}
            onChange={(e) => onChange({ ...filters, category: e.target.value, page: 1 })}
            className="pb-input text-sm sm:text-xs py-2"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252] mb-2">
            Manufacturer / Brand
          </label>
          <select
            value={filters.brand}
            onChange={(e) => onChange({ ...filters, brand: e.target.value, page: 1 })}
            className="pb-input text-sm sm:text-xs py-2"
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
          <label className="block font-semibold uppercase tracking-wider text-[11px] text-[#525252]">
            Vehicle Make &amp; Model
          </label>
          <select
            value={filters.make}
            onChange={(e) => onChange({ ...filters, make: e.target.value, page: 1 })}
            className="pb-input text-sm sm:text-xs py-2"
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
            className="pb-input text-sm sm:text-xs py-2"
          />
          <input
            type="number"
            value={filters.year}
            onChange={(e) => onChange({ ...filters, year: e.target.value, page: 1 })}
            placeholder="Year (e.g. 2021)"
            className="pb-input text-sm sm:text-xs py-2"
          />
        </div>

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
              className="pb-input text-sm sm:text-xs py-2"
            />
            <input
              type="number"
              min="0"
              value={filters.maxPrice}
              onChange={(e) => onChange({ ...filters, maxPrice: e.target.value, page: 1 })}
              placeholder="Max"
              className="pb-input text-sm sm:text-xs py-2"
            />
          </div>
        </div>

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
            <label key={opt.value} className="flex items-center gap-2.5 cursor-pointer py-1">
              <input
                type="radio"
                name="stockStatus"
                checked={filters.stockStatus === opt.value}
                onChange={() => onChange({ ...filters, stockStatus: opt.value, page: 1 })}
                className="accent-black w-4 h-4"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="p-3 border-t border-[#E5E5E5] bg-[#F8F9FA] lg:hidden">
        <button type="button" onClick={onClose} className="w-full pb-btn-primary text-xs">
          Show Matching Parts
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Static Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 self-start">{filterBody}</aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={onClose} />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-white shadow-2xl">
            {filterBody}
          </aside>
        </div>
      )}
    </>
  );
}
