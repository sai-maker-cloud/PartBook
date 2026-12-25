import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Plus, Zap } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage, useLocalizedProduct } from '../context/LanguageContext';

export function StockBadge({ stock, threshold = 5 }) {
  const { t } = useLanguage();
  if (stock <= 0) {
    return (
      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border border-[#A3A3A3] text-[#525252] bg-[#F8F9FA]">
        {t('stock_out')}
      </span>
    );
  }
  if (stock < threshold) {
    return (
      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border border-black text-black bg-white">
        {t('stock_low', { stock })}
      </span>
    );
  }
  return (
    <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-black text-white border border-black">
      {t('stock_in')}
    </span>
  );
}

export default function ProductCard({ product }) {
  const navigate = useNavigate();
  const { cart, addToCart } = useCart();
  const { t } = useLanguage();
  const displayProduct = useLocalizedProduct(product);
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
    <div className="group border border-[#E5E5E5] hover:border-black bg-white flex flex-col pb-card-hover">
      <Link to={`/parts/${product._id}`} className="block relative aspect-square bg-[#F8F9FA] overflow-hidden border-b border-[#E5E5E5]">
        <img
          src={primaryImage}
          alt={displayProduct.name}
          className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-[1.03] transition-all duration-300 ease-out"
        />
        <div className="absolute top-2.5 left-2.5">
          <StockBadge stock={product.stock} threshold={product.lowStockThreshold || 5} />
        </div>
      </Link>

      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] uppercase tracking-wider text-[#525252] mb-1">
            <span className="font-semibold text-black truncate">{product.brand}</span>
          </div>

          <Link
            to={`/parts/${product._id}`}
            className="block text-xs sm:text-sm font-semibold text-black leading-snug hover:underline line-clamp-2"
          >
            {displayProduct.name}
          </Link>

          {displayProduct.description && (
            <p className="text-[11px] text-[#525252] mt-1 line-clamp-2 leading-snug">
              {displayProduct.description}
            </p>
          )}

          <p className="text-[10px] sm:text-[11px] text-[#525252] mt-1 truncate">
            {t('common_partNo')}: <span className="font-mono">{product.partNumber || product.oemNumber || product.sku}</span>
          </p>

          {product.compatibleVehicles?.length > 0 && (
            <p className="text-[10px] sm:text-[11px] text-[#525252] mt-1 truncate">
              {t('card_fits', {
                make: product.compatibleVehicles[0].make,
                model: product.compatibleVehicles[0].model,
                from: product.compatibleVehicles[0].yearFrom,
                to: product.compatibleVehicles[0].yearTo
              })}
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
                +{product.effectiveTaxRate ?? 18}% {t('common_gst')}
              </span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-[#525252]">
              {t('common_left', { count: product.stock })}
            </span>
          </div>

          {errorMsg && <p className="text-[11px] text-black bg-[#F8F9FA] border border-black px-2 py-1 mb-2">{errorMsg}</p>}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={product.stock <= 0 || adding || buying}
              onClick={handleQuickAdd}
              aria-label={t('card_addToCart')}
              className="w-full pb-btn-secondary py-2 px-1.5 text-[11px] gap-1 whitespace-nowrap"
            >
              {addedFeedback ? (
                <>
                  <Check className="w-3 h-3 shrink-0" /> {t('card_added')}
                </>
              ) : (
                <>
                  <Plus className="w-3 h-3 shrink-0" />
                  <span className="min-[440px]:hidden">
                    {product.stock <= 0 ? t('card_none') : adding ? '...' : t('card_add')}
                  </span>
                  <span className="hidden min-[440px]:inline">
                    {product.stock <= 0 ? t('card_noStock') : adding ? t('card_adding') : t('card_addToCart')}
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
              <span>{product.stock <= 0 ? t('card_noStock') : buying ? t('card_buying') : t('card_buyNow')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
