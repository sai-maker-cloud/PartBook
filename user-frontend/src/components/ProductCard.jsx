import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Plus, Zap } from 'lucide-react';
import { useCart } from '../context/CartContext';

export function StockBadge({ stock, threshold = 5 }) {
  if (stock <= 0) {
    return (
      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border border-[#A3A3A3] text-[#525252] bg-[#F8F9FA]">
        Out of Stock
      </span>
    );
  }
  if (stock < threshold) {
    return (
      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border border-black text-black bg-white">
        Low Stock ({stock})
      </span>
    );
  }
  return (
    <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-black text-white border border-black">
      In Stock
    </span>
  );
}

export default function ProductCard({ product }) {
  const navigate = useNavigate();
  const { cart, addToCart } = useCart();
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const primaryImage =
    product.images?.find((i) => i.isPrimary)?.url ||
    product.images?.[0]?.url ||
    'https://placehold.co/600x600/F8F9FA/1A1A1A?text=PARTBOOK';

  const handleQuickAdd = async () => {
    setErrorMsg('');
    setAdding(true);
    try {
      const res = await addToCart(product._id, 1);
      if (res.ok) {
        setAddedFeedback(true);
        setTimeout(() => setAddedFeedback(false), 1500);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleBuyNow = async () => {
    setErrorMsg('');
    setBuying(true);
    try {
      const existing = cart.items?.find((item) => item.productId === product._id);
      if (existing && existing.quantity >= product.stock) {
        navigate('/cart');
        return;
      }
      const res = await addToCart(product._id, 1);
      if (res.ok) {
        navigate('/cart');
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBuying(false);
    }
  };

  return (
    <div className="group border border-[#E5E5E5] hover:border-black bg-white transition-colors flex flex-col">
      <Link to={`/parts/${product._id}`} className="block relative aspect-square bg-[#F8F9FA] overflow-hidden border-b border-[#E5E5E5]">
        <img
          src={primaryImage}
          alt={product.name}
          className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all duration-300"
        />
        <div className="absolute top-2.5 left-2.5">
          <StockBadge stock={product.stock} threshold={product.lowStockThreshold || 5} />
        </div>
      </Link>

      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] uppercase tracking-wider text-[#525252] mb-1">
            <span className="font-semibold text-black truncate">{product.brand}</span>
            <span className="truncate hidden sm:inline">SKU: {product.sku}</span>
          </div>

          <Link
            to={`/parts/${product._id}`}
            className="block text-xs sm:text-sm font-semibold text-black leading-snug hover:underline line-clamp-2"
          >
            {product.name}
          </Link>

          <p className="text-[10px] sm:text-[11px] text-[#525252] mt-1 truncate">
            OEM: <span className="font-mono">{product.oemNumber}</span>
          </p>

          {product.compatibleVehicles?.length > 0 && (
            <p className="text-[10px] sm:text-[11px] text-[#525252] mt-1 truncate">
              Fits: {product.compatibleVehicles[0].make} {product.compatibleVehicles[0].model} (
              {product.compatibleVehicles[0].yearFrom}-{product.compatibleVehicles[0].yearTo})
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-[#E5E5E5]">
          <div className="flex items-baseline justify-between mb-2">
            <div>
              <span className="text-base sm:text-lg font-bold text-black">
                &#8377;{Number(product.price).toLocaleString('en-IN')}
              </span>
              <span className="ml-1 text-[10px] text-[#525252] hidden sm:inline">
                +{product.effectiveTaxRate ?? 18}% GST
              </span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-[#525252]">{product.stock} left</span>
          </div>

          {errorMsg && <p className="text-[11px] text-black bg-[#F8F9FA] border border-black px-2 py-1 mb-2">{errorMsg}</p>}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={product.stock <= 0 || adding || buying}
              onClick={handleQuickAdd}
              aria-label="Add to Cart"
              className="w-full pb-btn-secondary py-2 px-1.5 text-[11px] gap-1 whitespace-nowrap"
            >
              {addedFeedback ? (
                <>
                  <Check className="w-3 h-3 shrink-0" /> Added
                </>
              ) : (
                <>
                  <Plus className="w-3 h-3 shrink-0" />
                  <span className="min-[440px]:hidden">
                    {product.stock <= 0 ? 'None' : adding ? '...' : 'Add'}
                  </span>
                  <span className="hidden min-[440px]:inline">
                    {product.stock <= 0 ? 'No Stock' : adding ? 'Adding...' : 'Add to Cart'}
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={product.stock <= 0 || adding || buying}
              onClick={handleBuyNow}
              className="w-full pb-btn-primary py-2 px-1.5 text-[11px] gap-1 whitespace-nowrap"
            >
              <Zap className="w-3 h-3 shrink-0" />
              <span>{product.stock <= 0 ? 'No Stock' : buying ? 'Buying...' : 'Buy Now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
