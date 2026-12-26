import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Shield, ShoppingBag, Zap } from 'lucide-react';
import { apiRequest } from '../api/client';
import Header from '../components/Header';
import { StockBadge } from '../components/ProductCard';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useLanguage, useLocalizedProduct } from '../context/LanguageContext';

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, openAuthModal } = useAuth();
  const { cart, addToCart, updateItemQuantity } = useCart();
  const { language, t, tCategory } = useLanguage();
  const prevIdRef = useRef(null);

  const [product, setProduct] = useState(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [addedMsg, setAddedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const isNewProduct = prevIdRef.current !== id;
    prevIdRef.current = id;
    let cancelled = false;

    async function load() {
      if (isNewProduct) {
        setLoading(true);
      }
      try {
        const res = await apiRequest(`/products/${id}?lang=${encodeURIComponent(language || 'en')}`);
        if (cancelled) return;
        setProduct(res.product);
        if (isNewProduct) {
          setActiveImageIdx(0);
          setQuantity(1);
        }
      } catch (err) {
        if (!cancelled && isNewProduct) {
          setErrorMsg(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id, language]);

  const displayProduct = useLocalizedProduct(product);

  const handleAddToCart = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await addToCart(product._id, quantity);
      if (res.ok) {
        setAddedMsg('Added to shopping cart');
        setTimeout(() => setAddedMsg(''), 2000);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBuyNow = async () => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setErrorMsg('');
    setBuying(true);
    try {
      const existing = cart.items?.find((item) => item.productId === product._id);
      if (existing && existing.quantity + quantity > product.stock) {
        const targetQty = Math.min(product.stock, Math.max(existing.quantity, quantity));
        if (targetQty !== existing.quantity) {
          await updateItemQuantity(product._id, targetQty);
        }
        navigate('/cart');
        return;
      }
      const res = await addToCart(product._id, quantity);
      if (res.ok) {
        navigate('/cart');
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBuying(false);
    }
  };

  const qtyMax = Math.max(1, product?.stock || 1);
  const qtyProgressPct = qtyMax > 1 ? Math.round(((quantity - 1) / (qtyMax - 1)) * 100) : 100;

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <Header />

      <main className="max-w-[1280px] mx-auto px-3 sm:px-6 py-6 sm:py-8 pb-page-enter">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52525B] hover:text-[#F97316] mb-5 transition-colors duration-150"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {t('detail_back')}
        </Link>

        {loading ? (
          <div className="border border-[#E4E4E7] rounded-3xl h-[460px] pb-skeleton" />
        ) : !product ? (
          <div className="border border-[#E4E4E7] rounded-3xl bg-white p-10 text-center">
            <p className="text-sm font-bold text-[#18181B]">{errorMsg || t('detail_notFound')}</p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Reference Image 1 Inspired Diagonal Split Product Showcase */}
            <div className="relative overflow-hidden rounded-3xl bg-white border border-[#E4E4E7] shadow-sm grid grid-cols-1 lg:grid-cols-12">
              {/* Diagonal Orange Left/Top Backdrop (Same geometry on Mobile & PC) */}
              <div className="relative lg:col-span-6 p-6 pb-12 sm:p-10 flex flex-col items-center justify-center">
                <div className="hidden lg:block absolute inset-0 bg-[#F97316] pb-detail-slant pb-diag-reveal" />
                <div className="hidden lg:block absolute inset-y-0 left-0 w-[60%] bg-[#EA580C]/35 pb-detail-slant pointer-events-none" />
                <div className="lg:hidden absolute inset-0 bg-[#F97316] pb-detail-slant-mobile pointer-events-none" />
                <div className="lg:hidden absolute inset-0 bg-[#EA580C]/35 pb-detail-slant-inner-mobile pointer-events-none" />

                <span
                  aria-hidden="true"
                  className="pb-vertical-label absolute left-2.5 sm:left-4 top-1/2 -translate-y-1/2 text-white/20 font-black text-2xl sm:text-3xl lg:text-4xl leading-none tracking-[0.14em] uppercase select-none pointer-events-none z-10"
                >
                  {product.brand}
                </span>

                <div className="relative z-10 w-full max-w-sm sm:max-w-md aspect-square rounded-2xl overflow-hidden bg-white border-4 border-white shadow-[0_24px_48px_-16px_rgba(24,24,27,0.35)]">
                  <img
                    key={activeImageIdx}
                    src={
                      product.images?.[activeImageIdx]?.url ||
                      'https://placehold.co/800x800/FAFAFA/18181B?text=PARTBOOK'
                    }
                    alt={displayProduct.name}
                    className="w-full h-full object-cover pb-tab-panel"
                  />
                </div>

                {product.images?.length > 1 && (
                  <div className="relative z-10 mt-5 flex flex-wrap justify-center gap-2.5">
                    {product.images.map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        className={`w-14 h-14 rounded-xl border-2 overflow-hidden bg-white transition-all duration-150 active:scale-[0.95] ${
                          activeImageIdx === idx
                            ? 'border-[#18181B] shadow-md scale-105'
                            : 'border-white/70 opacity-80 hover:opacity-100 hover:border-white'
                        }`}
                      >
                        <img src={img.url} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Details & Purchase Controls */}
              <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-center space-y-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[#FFF7ED] text-[#F97316] border border-[#FDBA74]">
                      {product.brand}
                    </span>
                    <span className="text-xs font-medium text-[#52525B]">
                      {tCategory(product.category)}
                    </span>
                    <StockBadge stock={product.stock} threshold={product.lowStockThreshold || 5} />
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-black text-[#18181B] leading-tight">
                    {displayProduct.name}
                  </h1>

                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#52525B]">
                    <span className="bg-[#FAFAFA] border border-[#E4E4E7] rounded-full px-3 py-1">
                      {t('detail_partNumber')}{' '}
                      <strong className="text-[#18181B] font-mono">
                        {product.partNumber || product.oemNumber || product.sku}
                      </strong>
                    </span>
                    <span className="text-[11px] font-mono text-[#71717A] truncate max-w-[200px]">
                      ID: {product._id}
                    </span>
                  </div>

                  <div className="mt-6">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#71717A]">
                      {t('detail_gstRate')} ({product.effectiveTaxRate ?? 18}%)
                    </p>
                    <div className="flex items-baseline gap-3 mt-1">
                      <span className="text-3xl sm:text-4xl font-black text-[#18181B]">
                        &#8377;{Number(product.price).toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs font-semibold text-[#F97316]">
                        {t('detail_unitsAvail', {
                          rate: product.effectiveTaxRate ?? 18,
                          stock: product.stock
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quantity Selector with Orange Accent Bar echoing reference size slider */}
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-[#18181B]">
                      {t('detail_quantity')}
                    </label>
                    <div className="inline-flex items-center rounded-full border border-[#18181B] bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-9 h-9 text-sm font-bold text-[#18181B] hover:bg-[#FAFAFA] transition-colors"
                      >
                        -
                      </button>
                      <span className="w-10 text-center text-sm font-bold text-[#18181B]">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={quantity >= product.stock}
                        onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                        className="w-9 h-9 text-sm font-bold text-[#18181B] hover:bg-[#FAFAFA] disabled:opacity-40 transition-colors"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#E4E4E7] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#F97316] transition-all duration-300"
                      style={{ width: `${Math.max(8, qtyProgressPct)}%` }}
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs font-medium border border-[#F97316] bg-[#FFF7ED] text-[#18181B] rounded-xl px-3.5 py-2.5 pb-slide-down">
                    {errorMsg}
                  </p>
                )}

                {addedMsg && (
                  <p className="text-xs font-semibold border border-[#18181B] bg-[#18181B] text-[#FAFAFA] rounded-xl px-3.5 py-2.5 flex items-center gap-2 pb-slide-down">
                    <Check className="w-4 h-4 text-[#F97316]" /> {t('detail_addedToast')}
                  </p>
                )}

                {/* Bold Pill CTAs echoing Reference Image 1 */}
                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <button
                    type="button"
                    disabled={product.stock <= 0 || busy || buying}
                    onClick={handleAddToCart}
                    className="flex-1 pb-btn-primary py-3 text-sm gap-2"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {busy ? t('card_adding') : t('card_addToCart')}
                  </button>
                  <button
                    type="button"
                    disabled={product.stock <= 0 || busy || buying}
                    onClick={handleBuyNow}
                    className="flex-1 pb-btn-secondary py-3 text-sm gap-2"
                  >
                    <Zap className="w-4 h-4" />
                    {buying ? t('detail_addingAndProceeding') : t('card_buyNow')}
                  </button>
                </div>

                <p className="text-[11px] text-[#52525B] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#F97316] shrink-0" />
                  {t('detail_stockGuarantee')}
                </p>
              </div>
            </div>

            {/* Full Translated Description Card */}
            <div className="bg-white border border-[#E4E4E7] rounded-3xl p-6 sm:p-8 shadow-sm">
              <p className="text-sm sm:text-base text-[#18181B] leading-relaxed whitespace-pre-line">
                {displayProduct.description}
              </p>
            </div>

            {/* Technical Metadata Table */}
            <div className="bg-white border border-[#E4E4E7] rounded-3xl p-6 sm:p-8 shadow-sm">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#18181B] flex items-center gap-2 mb-4">
                <span className="w-1.5 h-4 rounded-full bg-[#F97316]" />
                {t('detail_specsTitle')}
              </h2>
              <div className="border border-[#E4E4E7] rounded-2xl overflow-hidden overflow-x-auto">
                <table className="w-full text-xs">
                  <tbody>
                    <tr className="border-b border-[#E4E4E7]">
                      <th className="text-left p-3 bg-[#FAFAFA] font-bold text-[#18181B] w-36 sm:w-48 whitespace-nowrap">
                        {t('common_partNo')}
                      </th>
                      <td className="p-3 font-mono font-semibold text-[#18181B] break-all sm:break-normal">
                        {product.partNumber || product.oemNumber || product.sku}
                      </td>
                    </tr>
                    <tr className="border-b border-[#E4E4E7] last:border-b-0">
                      <th className="text-left p-3 bg-[#FAFAFA] font-bold text-[#18181B] whitespace-nowrap">
                        {t('detail_gstRate')}
                      </th>
                      <td className="p-3 font-semibold text-[#F97316]">
                        {product.effectiveTaxRate ?? 18}%
                      </td>
                    </tr>
                    {(displayProduct.technicalSpecs || []).map((spec, idx) => (
                      <tr key={idx} className="border-b border-[#E4E4E7] last:border-b-0">
                        <th className="text-left p-3 bg-[#FAFAFA] font-bold text-[#18181B]">
                          {spec.key}
                        </th>
                        <td className="p-3 text-[#52525B]">{spec.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Compatible Vehicles */}
            {product.compatibleVehicles?.length > 0 && (
              <div className="bg-white border border-[#E4E4E7] rounded-3xl p-6 sm:p-8 shadow-sm">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#18181B] flex items-center gap-2 mb-4">
                  <span className="w-1.5 h-4 rounded-full bg-[#F97316]" />
                  {t('detail_compatTitle')}
                </h2>
                <div className="border border-[#E4E4E7] rounded-2xl overflow-hidden overflow-x-auto">
                  <table className="w-full text-xs min-w-[420px]">
                    <thead>
                      <tr className="bg-[#18181B] text-[#FAFAFA] text-left">
                        <th className="p-3 font-bold">{t('detail_make')}</th>
                        <th className="p-3 font-bold">{t('detail_model')}</th>
                        <th className="p-3 font-bold">{t('detail_years')}</th>
                        <th className="p-3 font-bold">{t('detail_engine')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {product.compatibleVehicles.map((v, idx) => (
                        <tr
                          key={idx}
                          className="border-b border-[#E4E4E7] last:border-b-0 hover:bg-[#FAFAFA] transition-colors"
                        >
                          <td className="p-3 font-bold text-[#18181B]">{v.make}</td>
                          <td className="p-3 text-[#18181B]">{v.model}</td>
                          <td className="p-3 text-[#52525B]">
                            {v.yearFrom} – {v.yearTo}
                          </td>
                          <td className="p-3 text-[#52525B]">{v.engine || t('detail_allVariants')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
