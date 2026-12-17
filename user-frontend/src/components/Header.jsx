import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Car,
  ChevronDown,
  LogOut,
  Package,
  Search,
  ShoppingBag,
  User,
  Wrench
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const CATEGORIES = [
  'All Parts',
  'Engine & Drivetrain',
  'Braking System',
  'Suspension & Steering',
  'Electrical & Lighting',
  'Filters & Fluids',
  'Clutch & Transmission',
  'Cooling & HVAC'
];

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

  const [inputVal, setInputVal] = useState(searchQuery || '');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const searchWrapRef = useRef(null);

  useEffect(() => {
    setInputVal(searchQuery || '');
  }, [searchQuery]);

  useEffect(() => {
    function handleOutside(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = inputVal.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest(`/products/autocomplete?q=${encodeURIComponent(trimmed)}`);
        setSuggestions(res.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [inputVal]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (onSearchSubmit) {
      onSearchSubmit(inputVal);
    } else {
      navigate(`/?q=${encodeURIComponent(inputVal)}`);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#E5E5E5]">
      {/* Top Main Bar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 bg-black text-white flex items-center justify-center font-bold text-sm tracking-tight">
            PB
          </div>
          <div className="leading-none">
            <span className="font-bold text-lg tracking-tight text-black">PARTBOOK</span>
            <span className="block text-[10px] uppercase tracking-[0.18em] text-[#525252]">
              OEM &amp; Garage Supply
            </span>
          </div>
        </Link>

        {/* Instant Autocomplete Search */}
        <div ref={searchWrapRef} className="relative flex-1 max-w-2xl">
          <form onSubmit={handleSubmit} className="flex">
            <input
              type="text"
              value={inputVal}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setInputVal(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="Search by Part Name, OEM #, SKU, or Vehicle (e.g. Innova, Swift, 04465)..."
              className="w-full h-10 px-3.5 text-sm border border-[#E5E5E5] focus:border-black focus:outline-none bg-[#F8F9FA] focus:bg-white"
            />
            <button
              type="submit"
              aria-label="Search parts"
              className="h-10 px-4 bg-black text-white flex items-center justify-center hover:bg-[#1A1A1A]"
            >
              <Search className="w-4 h-4" />
            </button>
          </form>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-11 bg-white border border-black shadow-lg z-50 max-h-96 overflow-y-auto">
              {suggestions.map((item) => (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => {
                    setShowSuggestions(false);
                    navigate(`/parts/${item._id}`);
                  }}
                  className="w-full text-left px-3.5 py-2.5 border-b border-[#E5E5E5] last:border-b-0 hover:bg-[#F8F9FA] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-black truncate">{item.name}</p>
                    <p className="text-xs text-[#525252]">
                      {item.brand} &bull; SKU: {item.sku} &bull; OEM: {item.oemNumber}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-black">
                      &#8377;{Number(item.price).toFixed(0)}
                    </p>
                    <p className="text-[11px] text-[#525252]">
                      {item.stock > 0 ? `${item.stock} in stock` : 'Out of stock'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setVehicleOpen((v) => !v)}
            className="hidden md:inline-flex items-center gap-1.5 h-10 px-3 border border-[#E5E5E5] text-xs font-medium hover:border-black"
          >
            <Car className="w-4 h-4" />
            <span>
              {vehicleFilter?.make
                ? `${vehicleFilter.make} ${vehicleFilter.model || ''}`.trim()
                : 'Vehicle Fit'}
            </span>
          </button>

          <Link
            to="/request-part"
            className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3 border border-[#E5E5E5] text-xs font-medium hover:border-black"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Request Part</span>
          </Link>

          <Link
            to="/cart"
            className="relative inline-flex items-center gap-1.5 h-10 px-3 border border-[#E5E5E5] text-xs font-medium hover:border-black"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="hidden sm:inline">Cart</span>
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-black text-white text-[11px] font-semibold">
              {itemCount}
            </span>
          </Link>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 h-10 px-3 border border-black bg-black text-white text-xs font-medium"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {user.fullName.split(' ')[0]}
                </span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 top-11 w-56 bg-white border border-black shadow-lg z-50">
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
                      {user.isVerified ? 'OTP Verified' : 'Verification Pending'}
                    </span>
                  </div>
                  <Link
                    to="/dashboard"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-[#F8F9FA] border-b border-[#E5E5E5]"
                  >
                    <Package className="w-3.5 h-3.5" /> Orders &amp; Dashboard
                  </Link>
                  <Link
                    to="/request-part"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-[#F8F9FA] border-b border-[#E5E5E5]"
                  >
                    <Wrench className="w-3.5 h-3.5" /> Request Unavailable Part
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
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="h-10 px-4 bg-black text-white text-xs font-semibold hover:bg-[#1A1A1A]"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Vehicle Quick Compatibility Bar */}
      {vehicleOpen && onVehicleFilterChange && (
        <div className="bg-[#F8F9FA] border-t border-[#E5E5E5]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#525252] mr-1">
              Vehicle Compatibility:
            </span>
            <input
              type="text"
              value={vehicleFilter.make || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, make: e.target.value })}
              placeholder="Make (e.g. Toyota)"
              className="h-8 px-2.5 text-xs border border-[#E5E5E5] bg-white focus:border-black focus:outline-none w-36"
            />
            <input
              type="text"
              value={vehicleFilter.model || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, model: e.target.value })}
              placeholder="Model (e.g. Innova)"
              className="h-8 px-2.5 text-xs border border-[#E5E5E5] bg-white focus:border-black focus:outline-none w-36"
            />
            <input
              type="number"
              value={vehicleFilter.year || ''}
              onChange={(e) => onVehicleFilterChange({ ...vehicleFilter, year: e.target.value })}
              placeholder="Year (e.g. 2021)"
              className="h-8 px-2.5 text-xs border border-[#E5E5E5] bg-white focus:border-black focus:outline-none w-28"
            />
            <button
              type="button"
              onClick={() => {
                onVehicleFilterChange({ make: '', model: '', year: '' });
                setVehicleOpen(false);
              }}
              className="h-8 px-3 text-xs border border-[#E5E5E5] bg-white hover:border-black"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Category Navigation Strip */}
      <nav className="border-t border-[#E5E5E5] bg-white overflow-x-auto">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center gap-1 h-10">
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
                {cat}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
