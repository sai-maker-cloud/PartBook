import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { CheckCircle2, Download, Mail, ShieldAlert, Trash2 } from 'lucide-react';
import { apiRequest, downloadPdfReport } from '../api/client';
import Header from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const stripePublishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '';
const hasLiveStripeKey =
  Boolean(stripePublishableKey) && !stripePublishableKey.includes('placeholder');
const stripePromise = hasLiveStripeKey ? loadStripe(stripePublishableKey) : null;

function StripeCardConfirmation({ pendingStripe, onSuccess, onError }) {
  const stripe = useStripe();
  const elements = useElements();
  const [confirming, setConfirming] = useState(false);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setConfirming(true);
    try {
      const cardElement = elements.getElement(CardElement);
      const result = await stripe.confirmCardPayment(pendingStripe.clientSecret, {
        payment_method: { card: cardElement }
      });
      if (result.error) {
        onError(result.error.message || 'Stripe card confirmation failed');
        return;
      }
      if (result.paymentIntent?.status === 'succeeded') {
        const verifyRes = await apiRequest('/payments/stripe/verify', {
          method: 'POST',
          body: {
            orderId: pendingStripe.order.id,
            paymentIntentId: result.paymentIntent.id
          }
        });
        onSuccess(verifyRes);
      }
    } catch (err) {
      onError(err.message);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <form onSubmit={handleConfirm} className="border border-black bg-[#F8F9FA] p-5 space-y-4">
      <h3 className="text-xs font-bold uppercase tracking-wider">
        Complete Stripe Card Payment ({pendingStripe.order.orderNumber})
      </h3>
      <div className="p-3 bg-white border border-[#E5E5E5]">
        <CardElement options={{ style: { base: { fontSize: '14px', color: '#000000' } } }} />
      </div>
      <button type="submit" disabled={!stripe || confirming} className="pb-btn-primary w-full">
        {confirming ? 'Confirming with Stripe...' : `Confirm Card Payment (₹${pendingStripe.order.grandTotal})`}
      </button>
    </form>
  );
}

export default function CartCheckoutPage() {
  const location = useLocation();
  const directItem = location.state?.directItem || null;

  const { user, openAuthModal } = useAuth();
  const { cart, updateItemQuantity, removeItem, refreshCart } = useCart();

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [notes, setNotes] = useState('');
  const [provider, setProvider] = useState('razorpay');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [resendState, setResendState] = useState({ busy: false, message: '' });
  const [pendingStripe, setPendingStripe] = useState(null);

  useEffect(() => {
    if (user) {
      setDeliveryAddress(user.address || user.shopAddress || '');
      setRecipientName(user.fullName || '');
      apiRequest('/auth/addresses')
        .then((res) => setSavedAddresses(res.addresses || []))
        .catch(() => setSavedAddresses([]));
    }
  }, [user]);

  const displayItems = directItem
    ? [
      {
        productId: directItem.product._id,
        partNumber:
          directItem.product.partNumber || directItem.product.oemNumber || directItem.product.sku,
        sku: directItem.product.sku,
        partName: directItem.product.name,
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

      if (provider === 'razorpay' && !paymentIntent.sandbox) {
        if (!window.Razorpay) {
          throw new Error('Razorpay checkout script failed to load');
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
              ondismiss: () => reject(new Error('Razorpay payment cancelled before completion.'))
            }
          });
          rzp.on('payment.failed', (resp) => {
            reject(new Error(resp?.error?.description || 'Razorpay payment failed'));
          });
          rzp.open();
        });
      } else if (provider === 'stripe' && !paymentIntent.sandbox) {
        if (!stripePromise) {
          throw new Error('Configure VITE_STRIPE_PUBLISHABLE_KEY to complete live Stripe card payments');
        }
        setPendingStripe({
          order,
          clientSecret: paymentIntent.clientSecret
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
      } else if (paymentIntent.sandbox) {
        const verifyRes = await apiRequest('/payments/sandbox/verify', {
          method: 'POST',
          body: { orderId: order.id, paymentMethod: 'upi' }
        });
        await refreshCart();
        setConfirmedOrder(verifyRes);
      } else {
        throw new Error('Unsupported payment verification flow');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8">
        <h1 className="text-2xl font-bold tracking-tight mb-6">
          {directItem ? 'Express Buy Now Checkout' : 'Shopping Cart & Checkout'}
        </h1>

        {confirmedOrder ? (
          <div className="border border-black bg-[#F8F9FA] p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 mx-auto text-black" />
            <h2 className="text-xl font-bold">
              {confirmedOrder.paymentMethod === 'cod'
                ? 'Order Confirmed — Cash on Delivery'
                : 'Order Confirmed & Stock Locked'}
            </h2>
            <p className="text-xs text-[#525252]">
              Order ID: <strong className="text-black">{confirmedOrder.orderNumber}</strong> &bull;
              Invoice: <strong className="text-black">{confirmedOrder.invoiceNumber}</strong>
            </p>
            {confirmedOrder.paymentMethod === 'cod' && (
              <p className="text-xs font-semibold text-black border border-black bg-white px-3 py-2 inline-block">
                Pay when your order is delivered &bull; Stock is reserved for you
              </p>
            )}
            <div className="p-3 border border-[#E5E5E5] bg-white text-xs text-left space-y-1">
              {confirmedOrder.emailDelivery?.sent && confirmedOrder.emailDelivery?.mode !== 'sandbox' ? (
                <div className="space-y-1 text-black">
                  <p>
                    <strong>Email Sent:</strong> Your Order Report PDF was emailed to{' '}
                    <span className="font-mono">{confirmedOrder.emailDelivery.recipient}</span>.
                  </p>
                  <p className="text-[#525252]">
                    If you don&apos;t see it in Primary, please check your <strong>Spam / Junk</strong> folder and mark it &ldquo;Not spam&rdquo;.
                  </p>
                </div>
              ) : confirmedOrder.emailDelivery?.mode === 'failed' ? (
                <p className="text-black">
                  <strong>Email Delivery Failed:</strong>{' '}
                  {confirmedOrder.emailDelivery.error || 'Could not reach email service.'} Use the button below to download your PDF or retry email delivery.
                </p>
              ) : (
                <p className="text-[#525252]">
                  <strong>Email Sandbox Mode:</strong> Your Order Report PDF is generated below. Configure Brevo HTTPS API, Gmail REST API, or Gmail SMTP in <code>backend/.env</code> to send live emails.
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
                <Download className="w-4 h-4" /> Download Order Report PDF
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
                <Mail className="w-4 h-4" /> {resendState.busy ? 'Sending...' : 'Email Order PDF'}
              </button>
              <Link to="/dashboard" className="pb-btn-secondary text-xs">
                Track in Dashboard
              </Link>
            </div>
          </div>
        ) : !user ? (
          <div className="border border-[#E5E5E5] p-10 text-center space-y-3">
            <p className="text-sm font-semibold">Sign in to access your persistent cart and checkout.</p>
            <button type="button" onClick={() => openAuthModal('login')} className="pb-btn-primary text-xs">
              Sign In / Register
            </button>
          </div>
        ) : displayItems.length === 0 ? (
          <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-12 text-center space-y-3">
            <p className="text-sm font-semibold">Your shopping cart is empty</p>
            <Link to="/" className="pb-btn-primary text-xs">
              Browse Parts Catalog
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 space-y-6">
              {(!user.isVerified || !(user.address || user.shopAddress)) && (
                <div className="p-4 border border-black bg-[#F8F9FA] flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Gmail OTP verification &amp; Address are required before checkout.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    className="pb-btn-primary py-1.5 px-3 text-xs"
                  >
                    Verify Now
                  </button>
                </div>
              )}

              <div className="border border-[#E5E5E5]">
                <div className="px-4 py-3 bg-[#F8F9FA] border-b border-[#E5E5E5] text-xs font-bold uppercase tracking-wider">
                  Order Items ({displayItems.length})
                </div>
                <div className="divide-y divide-[#E5E5E5]">
                  {displayItems.map((item) => (
                    <div key={item.productId} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <img
                          src={
                            item.image ||
                            'https://placehold.co/120x120/F8F9FA/1A1A1A?text=PARTBOOK'
                          }
                          alt={item.partName}
                          className="w-16 h-16 object-cover border border-[#E5E5E5] bg-[#F8F9FA] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <Link
                            to={`/parts/${item.productId}`}
                            className="text-sm font-semibold hover:underline block truncate"
                          >
                            {item.partName}
                          </Link>
                          <p className="text-xs text-[#525252]">
                            Part No: {item.partNumber || item.oemNumber || item.sku} &bull; Unit: &#8377;
                            {item.unitPrice.toFixed(2)} &bull; GST: {item.taxRate}%
                          </p>
                          {item.exceedsStock && (
                            <p className="text-[11px] font-semibold text-black mt-1">
                              Warning: Only {item.stockAvailable} available in stock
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
                          <p className="text-[11px] text-[#525252]">Qty: {item.quantity}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form id="checkout-form" onSubmit={handleCheckout} className="border border-[#E5E5E5] p-5 space-y-4">
                <h2 className="text-xs font-bold uppercase tracking-wider">
                  Delivery Address &amp; Payment Method
                </h2>

                {savedAddresses.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      Choose Saved Delivery Location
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
                    <label className="block text-xs font-semibold mb-1">Full Name / Recipient</label>
                    <input
                      type="text"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="pb-input"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Payment Method</label>
                    <select
                      value={provider}
                      onChange={(e) => {
                        setProvider(e.target.value);
                        setPendingStripe(null);
                      }}
                      className="pb-input"
                    >
                      <option value="cod">Cash on Delivery (Pay on Delivery)</option>
                      <option value="razorpay">Razorpay (UPI / Cards / NetBanking)</option>
                      <option value="stripe">Stripe (Cards / International)</option>
                      <option value="sandbox">Dev Sandbox Instant Checkout</option>
                    </select>
                    {provider === 'cod' && (
                      <p className="text-[11px] text-[#525252] mt-1">
                        No online payment required now. Pay exact invoice total when delivered.
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Address *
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
                  <label className="block text-xs font-semibold mb-1">Dispatch Instructions</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="pb-input"
                    placeholder="Optional gate/bay delivery instructions"
                  />
                </div>
              </form>

              {pendingStripe && stripePromise && (
                <Elements stripe={stripePromise}>
                  <StripeCardConfirmation
                    pendingStripe={pendingStripe}
                    onError={setError}
                    onSuccess={async (verifyRes) => {
                      await refreshCart();
                      setPendingStripe(null);
                      setConfirmedOrder(verifyRes);
                    }}
                  />
                </Elements>
              )}
            </div>

            <div className="lg:col-span-4">
              <div className="border border-black bg-[#F8F9FA] p-5 space-y-4 sticky top-28">
                <h2 className="text-xs font-bold uppercase tracking-wider border-b border-[#E5E5E5] pb-3">
                  GST Price Summary
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#525252]">Subtotal (Excl. GST)</span>
                    <span>&#8377;{Number(subtotal).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#525252]">Total GST / Tax</span>
                    <span>&#8377;{Number(taxTotal).toFixed(2)}</span>
                  </div>
                  <div className="border-t border-black pt-3 flex justify-between text-base font-bold">
                    <span>{provider === 'cod' ? 'Amount Due on Delivery' : 'Grand Total'}</span>
                    <span>&#8377;{Number(grandTotal).toFixed(2)}</span>
                  </div>
                </div>

                {error && (
                  <p className="text-xs border border-black bg-white p-2.5 font-medium">{error}</p>
                )}

                <button
                  type="submit"
                  form="checkout-form"
                  disabled={busy || (!directItem && cart.hasStockIssues) || Boolean(pendingStripe)}
                  className="w-full pb-btn-primary"
                >
                  {busy
                    ? provider === 'cod'
                      ? 'Confirming COD Order...'
                      : 'Processing & Verifying Payment...'
                    : pendingStripe
                      ? 'Complete Card Form Below'
                      : provider === 'cod'
                        ? `Place COD Order (₹${Number(grandTotal).toFixed(2)})`
                        : `Pay ₹${Number(grandTotal).toFixed(2)}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
