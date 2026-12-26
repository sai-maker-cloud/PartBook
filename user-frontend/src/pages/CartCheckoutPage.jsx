import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Download, Mail, ShieldAlert, Trash2 } from 'lucide-react';
import { apiRequest, downloadPdfReport } from '../api/client';
import Header from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';

export default function CartCheckoutPage() {
  const location = useLocation();
  const directItem = location.state?.directItem || null;

  const { user, openAuthModal } = useAuth();
  const { cart, updateItemQuantity, removeItem, refreshCart } = useCart();
  const { language, t, localizeProduct, ensureProductTranslated } = useLanguage();

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [notes, setNotes] = useState('');
  const [provider, setProvider] = useState('razorpay');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [resendState, setResendState] = useState({ busy: false, message: '' });

  useEffect(() => {
    if (user) {
      setDeliveryAddress(user.address || user.shopAddress || '');
      setRecipientName(user.fullName || '');
      apiRequest('/auth/addresses')
        .then((res) => setSavedAddresses(res.addresses || []))
        .catch(() => setSavedAddresses([]));
    }
  }, [user]);

  useEffect(() => {
    if (directItem?.product) {
      ensureProductTranslated(directItem.product, language);
    }
    (cart.items || []).forEach((item) => {
      ensureProductTranslated(
        {
          _id: item.productId,
          name: item.partTranslations?.en?.name || item.partName,
          description: '',
          technicalSpecs: [],
          translations: item.partTranslations
        },
        language
      );
    });
  }, [directItem, cart.items, language, ensureProductTranslated]);

  const localizedDirectProduct = directItem ? localizeProduct(directItem.product) : null;
  const displayItems = directItem
    ? [
      {
        productId: directItem.product._id,
        partNumber:
          directItem.product.partNumber || directItem.product.oemNumber || directItem.product.sku,
        sku: directItem.product.sku,
        partName: localizedDirectProduct.name,
        partTranslations: directItem.product.translations,
        brand: directItem.product.brand,
        image: directItem.product.images?.[0]?.url || '',
        quantity: directItem.quantity,
        stockAvailable: directItem.product.stock,
        unitPrice: Number(directItem.product.price),
        taxRate: Number(directItem.product.effectiveTaxRate ?? 18),
        taxAmount:
          Math.round(
            ((Number(directItem.product.price) *
              directItem.quantity *
              Number(directItem.product.effectiveTaxRate ?? 18)) /
              100 +
              Number.EPSILON) *
            100
          ) / 100,
        lineTotal:
          Math.round(
            (Number(directItem.product.price) *
              directItem.quantity *
              (1 + Number(directItem.product.effectiveTaxRate ?? 18) / 100) +
              Number.EPSILON) *
            100
          ) / 100
      }
    ]
    : cart.items;

  const subtotal = directItem
    ? Number(directItem.product.price) * directItem.quantity
    : cart.subtotal;
  const taxTotal = directItem ? displayItems[0].taxAmount : cart.taxTotal;
  const grandTotal = Math.round((subtotal + taxTotal + Number.EPSILON) * 100) / 100;

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('login');
      return;
    }
    if (!user.isVerified || !(user.address || user.shopAddress)) {
      openAuthModal('login');
      return;
    }

    setError('');
    setBusy(true);
    try {
      const initRes = await apiRequest('/payments/initiate', {
        method: 'POST',
        body: {
          provider,
          deliveryAddress,
          recipientName,
          notes,
          ...(directItem
            ? {
              directItem: {
                productId: directItem.product._id,
                quantity: directItem.quantity
              }
            }
            : {})
        }
      });

      const { order, paymentIntent } = initRes;

      if (provider === 'razorpay') {
        if (!window.Razorpay) {
          throw new Error(t('checkout_rzpScriptError'));
        }
        await new Promise((resolve, reject) => {
          const rzp = new window.Razorpay({
            key: paymentIntent.keyId,
            amount: paymentIntent.amount,
            currency: paymentIntent.currency,
            name: 'Partbook',
            description: `Order ${order.orderNumber}`,
            order_id: paymentIntent.providerOrderId,
            prefill: {
              name: user.fullName,
              email: user.email,
              contact: user.mobileNumber || ''
            },
            theme: { color: '#000000' },
            handler: async (response) => {
              try {
                const verifyRes = await apiRequest('/payments/razorpay/verify', {
                  method: 'POST',
                  body: {
                    orderId: order.id,
                    razorpayOrderId: response.razorpay_order_id,
                    razorpayPaymentId: response.razorpay_payment_id,
                    razorpaySignature: response.razorpay_signature
                  }
                });
                await refreshCart();
                setConfirmedOrder(verifyRes);
                resolve();
              } catch (err) {
                reject(err);
              }
            },
            modal: {
              ondismiss: () => reject(new Error(t('checkout_rzpCancelled')))
            }
          });
          rzp.on('payment.failed', (resp) => {
            reject(new Error(resp?.error?.description || t('checkout_rzpFailed')));
          });
          rzp.open();
        });
      } else if (provider === 'cod') {
        const confirmRes = await apiRequest('/payments/cod/confirm', {
          method: 'POST',
          body: {
            orderId: order.id,
            clearCart: !directItem
          }
        });
        if (!directItem) {
          await refreshCart();
        }
        setConfirmedOrder(confirmRes);
      } else {
        throw new Error(t('checkout_unsupported'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <Header />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 pb-page-enter">
        <div className="flex items-center gap-3 mb-6">
          <span className="w-1.5 h-7 rounded-full bg-[#F97316]" />
          <h1 className="text-2xl font-black tracking-tight text-[#18181B]">
            {directItem ? t('checkout_titleDirect') : t('checkout_titleCart')}
          </h1>
        </div>

        {confirmedOrder ? (
          <div className="border border-[#E4E4E7] rounded-3xl bg-white p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4 shadow-md pb-modal-panel">
            <CheckCircle2 className="w-12 h-12 mx-auto text-[#F97316]" />
            <h2 className="text-xl font-black text-[#18181B]">
              {confirmedOrder.paymentMethod === 'cod'
                ? t('checkout_confirmedCod')
                : t('checkout_confirmedPaid')}
            </h2>
            <p className="text-xs text-[#525252]">
              {t('checkout_orderId')} <strong className="text-black">{confirmedOrder.orderNumber}</strong> &bull;{' '}
              {t('checkout_invoice')} <strong className="text-black">{confirmedOrder.invoiceNumber}</strong>
            </p>
            {confirmedOrder.paymentMethod === 'cod' && (
              <p className="text-xs font-semibold text-black border border-black bg-white px-3 py-2 inline-block">
                {t('checkout_codBanner')}
              </p>
            )}
            <div className="p-3 border border-[#E5E5E5] bg-white text-xs text-left space-y-1">
              {confirmedOrder.emailDelivery?.sent && confirmedOrder.emailDelivery?.mode !== 'sandbox' ? (
                <div className="space-y-1 text-black">
                  <p>
                    <strong>{t('checkout_emailSentPrefix')}</strong> {t('checkout_emailSentBody')}{' '}
                    <span className="font-mono">{confirmedOrder.emailDelivery.recipient}</span>.
                  </p>
                  <p className="text-[#525252]">
                    {t('checkout_emailSpamHint')}
                  </p>
                </div>
              ) : confirmedOrder.emailDelivery?.mode === 'failed' ? (
                <p className="text-black">
                  <strong>{t('checkout_emailFailedPrefix')}</strong>{' '}
                  {confirmedOrder.emailDelivery.error ? `${confirmedOrder.emailDelivery.error} — ` : ''}
                  {t('checkout_emailFailedBody')}
                </p>
              ) : (
                <p className="text-[#525252]">
                  <strong>{t('checkout_emailSandboxPrefix')}</strong> {t('checkout_emailSandboxBody')}
                </p>
              )}
              {resendState.message && (
                <p className="text-black font-medium pt-1">{resendState.message}</p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  downloadPdfReport(confirmedOrder.orderId, confirmedOrder.orderNumber)
                }
                className="pb-btn-primary text-xs gap-2"
              >
                <Download className="w-4 h-4" /> {t('checkout_downloadPdf')}
              </button>
              <button
                type="button"
                disabled={resendState.busy}
                onClick={async () => {
                  setResendState({ busy: true, message: '' });
                  try {
                    const res = await apiRequest(`/orders/${confirmedOrder.orderId}/resend-email`, {
                      method: 'POST'
                    });
                    if (res.emailDelivery) {
                      setConfirmedOrder((prev) => ({ ...prev, emailDelivery: res.emailDelivery }));
                    }
                    setResendState({ busy: false, message: res.message });
                  } catch (err) {
                    setResendState({ busy: false, message: err.message });
                  }
                }}
                className="pb-btn-secondary text-xs gap-1.5"
              >
                <Mail className="w-4 h-4" /> {resendState.busy ? t('checkout_sending') : t('checkout_emailOrderPdf')}
              </button>
              <Link to="/dashboard" className="pb-btn-secondary text-xs">
                {t('checkout_trackDashboard')}
              </Link>
            </div>
          </div>
        ) : !user ? (
          <div className="border border-[#E4E4E7] rounded-3xl bg-white p-10 text-center space-y-3 shadow-sm">
            <p className="text-sm font-semibold text-[#18181B]">{t('checkout_signInPrompt')}</p>
            <button type="button" onClick={() => openAuthModal('login')} className="pb-btn-primary text-xs">
              {t('checkout_signInRegister')}
            </button>
          </div>
        ) : displayItems.length === 0 ? (
          <div className="border border-[#E4E4E7] rounded-3xl bg-white p-12 text-center space-y-3 shadow-sm">
            <p className="text-sm font-semibold text-[#18181B]">{t('checkout_emptyCart')}</p>
            <Link to="/" className="pb-btn-primary text-xs">
              {t('checkout_browseCatalog')}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 space-y-6">
              {(!user.isVerified || !(user.address || user.shopAddress)) && (
                <div className="p-4 border border-[#F97316] rounded-2xl bg-[#FFF7ED] flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-[#18181B]">
                    <ShieldAlert className="w-4 h-4 text-[#F97316]" />
                    <span>{t('checkout_otpNotice')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    className="pb-btn-primary py-1.5 px-4 text-xs min-h-[34px]"
                  >
                    {t('common_verifyNow')}
                  </button>
                </div>
              )}

              <div className="border border-[#E4E4E7] rounded-3xl bg-white overflow-hidden shadow-sm">
                <div className="px-5 py-3.5 bg-[#18181B] text-[#FAFAFA] text-xs font-bold uppercase tracking-wider">
                  {t('checkout_orderItems', { count: displayItems.length })}
                </div>
                <div className="divide-y divide-[#E5E5E5]">
                  {displayItems.map((item) => {
                    const displayPartName =
                      item.partTranslations?.[language]?.name ||
                      localizeProduct({
                        _id: item.productId,
                        name: item.partTranslations?.en?.name || item.partName,
                        description: '',
                        technicalSpecs: [],
                        translations: item.partTranslations
                      }).name ||
                      item.partName;
                    return (
                    <div key={item.productId} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <img
                          src={
                            item.image ||
                            'https://placehold.co/120x120/F8F9FA/1A1A1A?text=PARTBOOK'
                          }
                          alt={displayPartName}
                          className="w-16 h-16 object-cover border border-[#E5E5E5] bg-[#F8F9FA] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <Link
                            to={`/parts/${item.productId}`}
                            className="text-sm font-semibold hover:underline block truncate"
                          >
                            {displayPartName}
                          </Link>
                          <p className="text-xs text-[#525252]">
                            {t('common_partNo')}: {item.partNumber || item.oemNumber || item.sku} &bull; {t('common_unit')}: &#8377;
                            {item.unitPrice.toFixed(2)} &bull; {t('common_gst')}: {item.taxRate}%
                          </p>
                          {item.exceedsStock && (
                            <p className="text-[11px] font-semibold text-black mt-1">
                              {t('checkout_stockWarning', { stock: item.stockAvailable })}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E5E5E5]">
                        {!directItem && (
                          <div className="flex items-center gap-2">
                            <div className="flex items-center border border-[#E5E5E5]">
                              <button
                                type="button"
                                onClick={() => updateItemQuantity(item.productId, item.quantity - 1)}
                                className="w-8 h-8 text-xs font-bold"
                              >
                                -
                              </button>
                              <span className="w-8 text-center text-xs font-semibold">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={item.quantity >= item.stockAvailable}
                                onClick={() => updateItemQuantity(item.productId, item.quantity + 1)}
                                className="w-8 h-8 text-xs font-bold disabled:opacity-40"
                              >
                                +
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItem(item.productId)}
                              className="p-2 text-[#525252] hover:text-black"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        <div className="text-right min-w-[90px]">
                          <p className="text-sm font-bold">
                            &#8377;{Number(item.lineTotal).toFixed(2)}
                          </p>
                          <p className="text-[11px] text-[#525252]">{t('common_qty')}: {item.quantity}</p>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>

              <form id="checkout-form" onSubmit={handleCheckout} className="border border-[#E4E4E7] rounded-3xl bg-white p-6 space-y-4 shadow-sm">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#18181B] flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-[#F97316]" />
                  {t('checkout_formTitle')}
                </h2>

                {savedAddresses.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      {t('checkout_chooseSaved')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {savedAddresses.map((addr) => (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => {
                            setDeliveryAddress(addr.address);
                            if (addr.recipientName || addr.shopName) {
                              setRecipientName(addr.recipientName || addr.shopName);
                            }
                          }}
                          className={`px-3 py-1.5 text-xs border ${deliveryAddress === addr.address
                            ? 'bg-black text-white border-black'
                            : 'bg-white text-black border-[#E5E5E5] hover:border-black'
                            }`}
                        >
                          {addr.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('checkout_recipientName')}</label>
                    <input
                      type="text"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="pb-input"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('checkout_paymentMethod')}</label>
                    <select
                      value={provider}
                      onChange={(e) => setProvider(e.target.value)}
                      className="pb-input"
                    >
                      <option value="razorpay">{t('checkout_optRazorpay')}</option>
                      <option value="cod">{t('checkout_optCod')}</option>
                    </select>
                    {provider === 'cod' && (
                      <p className="text-[11px] text-[#525252] mt-1">
                        {t('checkout_codHint')}
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {t('checkout_addressLabel')}
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    className="pb-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('checkout_notesLabel')}</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="pb-input"
                    placeholder={t('checkout_notesPlaceholder')}
                  />
                </div>
              </form>
            </div>

            <div className="lg:col-span-4">
              <div className="border border-[#18181B] rounded-3xl bg-white p-6 space-y-4 sticky top-28 shadow-md overflow-hidden">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#18181B] border-b border-[#E4E4E7] pb-3 flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-[#F97316]" />
                  {t('checkout_summaryTitle')}
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#525252]">{t('checkout_subtotal')}</span>
                    <span>&#8377;{Number(subtotal).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#525252]">{t('checkout_gstTotal')}</span>
                    <span>&#8377;{Number(taxTotal).toFixed(2)}</span>
                  </div>
                  <div className="border-t border-black pt-3 flex justify-between text-base font-bold">
                    <span>{provider === 'cod' ? t('checkout_amountDueCod') : t('checkout_grandTotal')}</span>
                    <span>&#8377;{Number(grandTotal).toFixed(2)}</span>
                  </div>
                </div>

                {error && (
                  <p className="text-xs border border-black bg-white p-2.5 font-medium pb-slide-down">{error}</p>
                )}

                <button
                  type="submit"
                  form="checkout-form"
                  disabled={busy || (!directItem && cart.hasStockIssues)}
                  className="w-full pb-btn-primary"
                >
                  {busy
                    ? provider === 'cod'
                      ? t('checkout_confirmingCod')
                      : t('checkout_processingPay')
                    : provider === 'cod'
                      ? t('checkout_placeCodBtn', { total: Number(grandTotal).toFixed(2) })
                      : t('checkout_payBtn', { total: Number(grandTotal).toFixed(2) })}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
