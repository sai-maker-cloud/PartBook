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

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 pb-page-enter">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525252] hover:text-black mb-6 transition-colors duration-150">
          <ArrowLeft className="w-3.5 h-3.5" /> {t('detail_back')}
        </Link>

        {loading ? (
          <div className="border border-[#E5E5E5] h-96 pb-skeleton" />
        ) : !product ? (
          <div className="border border-[#E5E5E5] p-10 text-center">
            <p className="text-sm font-semibold">{errorMsg || t('detail_notFound')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Image Gallery */}
            <div className="lg:col-span-6 space-y-3">
              <div className="aspect-square border border-[#E5E5E5] bg-[#F8F9FA] overflow-hidden">
                <img
                  key={activeImageIdx}
                  src={
                    product.images?.[activeImageIdx]?.url ||
                    'https://placehold.co/800x800/F8F9FA/1A1A1A?text=PARTBOOK'
                  }
                  alt={displayProduct.name}
                  className="w-full h-full object-cover pb-tab-panel"
                />
              </div>
              {product.images?.length > 1 && (
                <div className="grid grid-cols-5 gap-2">
                  {product.images.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      className={`aspect-square border overflow-hidden transition-all duration-150 active:scale-[0.96] ${
                        activeImageIdx === idx ? 'border-black ring-1 ring-black' : 'border-[#E5E5E5] opacity-80 hover:opacity-100 hover:border-black'
                      }`}
                    >
                      <img src={img.url} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Product Purchase & Specifications */}
            <div className="lg:col-span-6 space-y-6">
              <div className="border-b border-[#E5E5E5] pb-5">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 bg-[#F8F9FA] border border-[#E5E5E5]">
                    {product.brand}
                  </span>
                  <span className="text-xs text-[#525252]">{tCategory(product.category)}</span>
                  <StockBadge stock={product.stock} threshold={product.lowStockThreshold || 5} />
                </div>

                <h1 className="text-2xl font-bold text-black leading-tight">{displayProduct.name}</h1>

                <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#525252]">
                  <span>
                    {t('detail_partNumber')}{' '}
                    <strong className="text-black font-mono">
                      {product.partNumber || product.oemNumber || product.sku}
                    </strong>
                  </span>
                  <span>
                    ID: <span className="font-mono">{product._id}</span>
                  </span>
                </div>

                <div className="mt-5 flex items-baseline gap-3">
                  <span className="text-3xl font-bold text-black">
                    &#8377;{Number(product.price).toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs text-[#525252]">
                    {t('detail_unitsAvail', { rate: product.effectiveTaxRate ?? 18, stock: product.stock })}
                  </span>
                </div>
              </div>

              <p className="text-sm text-[#1A1A1A] leading-relaxed whitespace-pre-line">{displayProduct.description}</p>

              {/* Quantity & Action Buttons */}
              <div className="p-4 border border-[#E5E5E5] bg-[#F8F9FA] space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider">{t('detail_quantity')}</label>
                  <div className="flex items-center border border-black bg-white">
                    <button
                      type="button"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-8 h-8 text-sm font-bold disabled:opacity-40"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, product.stock)}
                      value={quantity}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(product.stock || 1, Number(e.target.value) || 1));
                        setQuantity(val);
                      }}
                      className="w-12 h-8 text-center text-xs font-semibold border-x border-[#E5E5E5] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={quantity >= product.stock}
                      onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                      className="w-8 h-8 text-sm font-bold disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs font-medium border border-black bg-white p-2">{errorMsg}</p>
                )}
                {addedMsg && (
                  <p className="text-xs font-medium border border-black bg-black text-white p-2 flex items-center gap-1.5 pb-slide-down">
                    <Check className="w-3.5 h-3.5" /> {t('detail_addedToast')}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={product.stock <= 0 || busy || buying}
                    onClick={handleAddToCart}
                    className="pb-btn-secondary gap-2"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {busy ? t('card_adding') : t('card_addToCart')}
                  </button>
                  <button
                    type="button"
                    disabled={product.stock <= 0 || busy || buying}
                    onClick={handleBuyNow}
                    className="pb-btn-primary gap-2"
                  >
                    <Zap className="w-4 h-4" />
                    {buying ? t('detail_addingAndProceeding') : t('card_buyNow')}
                  </button>
                </div>

                <p className="text-[11px] text-[#525252] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" /> {t('detail_stockGuarantee')}
                </p>
              </div>

              {/* Technical Metadata Table */}
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider mb-2">
                  {t('detail_specsTitle')}
                </h2>
                <div className="border border-[#E5E5E5] overflow-x-auto">
                  <table className="w-full text-xs">
                    <tbody>
                      <tr className="border-b border-[#E5E5E5]">
                        <th className="text-left p-2.5 bg-[#F8F9FA] font-semibold w-36 sm:w-44 whitespace-nowrap">{t('common_partNo')}</th>
                        <td className="p-2.5 font-mono break-all sm:break-normal">
                          {product.partNumber || product.oemNumber || product.sku}
                        </td>
                      </tr>
                      <tr className="border-b border-[#E5E5E5]">
                        <th className="text-left p-2.5 bg-[#F8F9FA] font-semibold whitespace-nowrap">{t('detail_gstRate')}</th>
                        <td className="p-2.5">{product.effectiveTaxRate ?? 18}%</td>
                      </tr>
                      {(displayProduct.technicalSpecs || []).map((spec, idx) => (
                        <tr key={idx} className="border-b border-[#E5E5E5] last:border-b-0">
                          <th className="text-left p-2.5 bg-[#F8F9FA] font-semibold">{spec.key}</th>
                          <td className="p-2.5">{spec.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Compatible Vehicles */}
              {product.compatibleVehicles?.length > 0 && (
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider mb-2">
                    {t('detail_compatTitle')}
                  </h2>
                  <div className="border border-[#E5E5E5] overflow-x-auto">
                    <table className="w-full text-xs min-w-[420px]">
                      <thead>
                        <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
                          <th className="p-2.5 font-semibold">{t('detail_make')}</th>
                          <th className="p-2.5 font-semibold">{t('detail_model')}</th>
                          <th className="p-2.5 font-semibold">{t('detail_years')}</th>
                          <th className="p-2.5 font-semibold">{t('detail_engine')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {product.compatibleVehicles.map((v, idx) => (
                          <tr key={idx} className="border-b border-[#E5E5E5] last:border-b-0">
                            <td className="p-2.5 font-medium">{v.make}</td>
                            <td className="p-2.5">{v.model}</td>
                            <td className="p-2.5">
                              {v.yearFrom} – {v.yearTo}
                            </td>
                            <td className="p-2.5 text-[#525252]">{v.engine || t('detail_allVariants')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
