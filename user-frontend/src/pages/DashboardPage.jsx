import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, Download, Mail, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { apiRequest, downloadPdfReport } from '../api/client';
import Header from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';

const TRACKING_STEPS = ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Completed'];

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, openAuthModal, updateProfile } = useAuth();
  const { refreshCart } = useCart();
  const { t, tStatus } = useLanguage();

  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [partRequests, setPartRequests] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);

  const [profileForm, setProfileForm] = useState({
    fullName: '',
    address: ''
  });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const [vehicleForm, setVehicleForm] = useState({
    nickname: '',
    make: '',
    model: '',
    year: new Date().getFullYear(),
    engine: ''
  });
  const [addressForm, setAddressForm] = useState({
    label: '',
    recipientName: '',
    address: '',
    isDefault: false
  });
  const [feedback, setFeedback] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [ordRes, reqRes, vehRes, addrRes] = await Promise.all([
        apiRequest('/orders'),
        apiRequest('/part-requests'),
        apiRequest('/auth/vehicles'),
        apiRequest('/auth/addresses')
      ]);
      setOrders(ordRes.orders || []);
      setPartRequests(reqRes.items || []);
      setVehicles(vehRes.vehicles || []);
      setAddresses(addrRes.addresses || []);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      setProfileForm({
        fullName: user.fullName || '',
        address: user.address || user.shopAddress || ''
      });
      loadData();
    }
  }, [user, loadData]);

  const handleCancelOrder = async (order) => {
    const promptText = order.isCod
      ? t('dash_cancelConfirmCod', { num: order.orderNumber })
      : t('dash_cancelConfirmOnline', { num: order.orderNumber });
    if (!window.confirm(promptText)) return;
    setFeedback('');
    try {
      const res = await apiRequest(`/orders/${order.id}/cancel`, { method: 'POST' });
      setFeedback(res.message);
      await loadData();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleReorder = async (orderId) => {
    setFeedback('');
    try {
      const res = await apiRequest(`/orders/${orderId}/reorder`, { method: 'POST' });
      await refreshCart();
      setFeedback(res.message);
      navigate('/cart');
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleResendOrderEmail = async (orderId) => {
    setFeedback('');
    try {
      const res = await apiRequest(`/orders/${orderId}/resend-email`, { method: 'POST' });
      setFeedback(res.message);
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setFeedback('');
    try {
      await updateProfile(profileForm);
      setFeedback(t('dash_msgProfileSaved'));
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setFeedback('');
    try {
      const res = await apiRequest('/auth/change-password', {
        method: 'POST',
        body: passwordForm
      });
      setPasswordForm({ currentPassword: '', newPassword: '' });
      setFeedback(res.message);
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleAddVehicle = async (e) => {
    e.preventDefault();
    setFeedback('');
    try {
      await apiRequest('/auth/vehicles', { method: 'POST', body: vehicleForm });
      setVehicleForm({ nickname: '', make: '', model: '', year: new Date().getFullYear(), engine: '' });
      setFeedback(t('dash_msgVehicleSaved'));
      await loadData();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    setFeedback('');
    try {
      await apiRequest('/auth/addresses', { method: 'POST', body: addressForm });
      setAddressForm({ label: '', recipientName: '', address: '', isDefault: false });
      setFeedback(t('dash_msgAddressSaved'));
      await loadData();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAFAFA]">
        <Header />
        <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4 pb-page-enter">
          <h1 className="text-xl font-black text-[#18181B]">{t('dash_title')}</h1>
          <p className="text-xs text-[#52525B]">
            {t('dash_signInDesc')}
          </p>
          <button type="button" onClick={() => openAuthModal('login')} className="pb-btn-primary text-xs">
            {t('common_signIn')}
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <Header />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 pb-page-enter">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] pb-5 mb-6">
          <div>
            <h1 className="text-2xl font-black text-[#18181B]">{user.fullName}</h1>
            <p className="text-xs text-[#52525B]">
              {user.email} &bull; {user.maskedMobile || t('dash_mobileNotSet')} &bull;{' '}
              <span className={user.isVerified ? 'text-[#F97316] font-semibold' : ''}>
                {user.isVerified ? t('dash_verifiedAcct') : t('dash_pendingAcct')}
              </span>
            </p>
          </div>
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-2 w-full sm:w-auto pb-1 sm:pb-0">
            {[
              { id: 'orders', label: t('dash_tabOrders', { count: orders.length }) },
              { id: 'garage', label: t('dash_tabGarage', { count: vehicles.length }) },
              { id: 'requests', label: t('dash_tabRequests', { count: partRequests.length }) },
              { id: 'profile', label: t('dash_tabProfile') }
            ].map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setTab(tabItem.id)}
                className={`px-4 py-2 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97] ${
                  tab === tabItem.id
                    ? 'bg-[#F97316] text-white border-[#F97316] shadow-sm'
                    : 'bg-white text-[#18181B] border-[#E4E4E7] hover:border-[#F97316]'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div className="mb-5 p-3 border border-black bg-[#F8F9FA] text-xs font-medium pb-slide-down">
            {feedback}
          </div>
        )}

        {tab === 'orders' && (
          <div className="space-y-4 pb-tab-panel">
            {loading ? (
              <div className="border border-[#E5E5E5] h-40 pb-skeleton" />
            ) : orders.length === 0 ? (
              <div className="border border-[#E5E5E5] p-10 text-center text-xs text-[#525252]">
                {t('dash_noOrders')} <Link to="/" className="underline text-black font-semibold">{t('dash_browseParts')}</Link>.
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="border border-[#E4E4E7] rounded-3xl bg-white p-5 space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-3">
                    <div>
                      <p className="text-sm font-bold">
                        {order.orderNumber}{' '}
                        <span className="text-xs font-normal text-[#525252]">
                          ({order.invoiceNumber})
                        </span>
                      </p>
                      <p className="text-[11px] text-[#525252] flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{t('dash_placed')} {new Date(order.createdAt).toLocaleString()}</span>
                        <span>&bull;</span>
                        <span>{t('dash_payment')} {tStatus(order.paymentStatus)}</span>
                        {order.isCod ? (
                          <span className="px-1.5 py-0.5 border border-black bg-[#F8F9FA] text-black font-bold text-[10px] uppercase">
                            {tStatus(order.paymentMethodLabel || 'Cash on Delivery')}
                          </span>
                        ) : order.paymentMethodLabel ? (
                          <span className="text-[#525252]">({tStatus(order.paymentMethodLabel)})</span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 text-[11px] font-bold uppercase border border-black bg-[#F8F9FA]">
                        {tStatus(order.status)}
                      </span>
                      <button
                        type="button"
                        onClick={() => downloadPdfReport(order.id, order.orderNumber)}
                        className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> {t('dash_orderReportPdf')}
                      </button>
                      {(order.paymentStatus === 'Paid' ||
                        (order.isCod && !['Pending', 'Cancelled'].includes(order.status))) && (
                        <button
                          type="button"
                          onClick={() => handleResendOrderEmail(order.id)}
                          className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5" /> {t('dash_emailPdf')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleReorder(order.id)}
                        className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> {t('dash_reorder')}
                      </button>
                      {['Pending', 'Confirmed'].includes(order.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelOrder(order)}
                          className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" /> {t('common_cancel')}
                        </button>
                      )}
                    </div>
                  </div>

                  {order.status !== 'Cancelled' && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 sm:gap-2 text-center text-[10px] sm:text-[11px]">
                      {TRACKING_STEPS.map((st, idx) => {
                        const currentIdx = TRACKING_STEPS.indexOf(order.status);
                        const done = idx <= currentIdx;
                        return (
                          <div
                            key={st}
                            className={`py-1.5 rounded-full border transition-colors ${
                              done
                                ? 'bg-[#F97316] text-white border-[#F97316] font-bold'
                                : 'bg-[#FAFAFA] text-[#71717A] border-[#E4E4E7]'
                            }`}
                          >
                            {tStatus(st)}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {order.trackingNumber && (
                    <p className="text-xs bg-[#F8F9FA] border border-[#E5E5E5] p-2.5">
                      {t('dash_tracking')} <strong>{order.courierName || t('dash_courier')}</strong> —{' '}
                      <span className="font-mono">{order.trackingNumber}</span>
                    </p>
                  )}

                  <div className="divide-y divide-[#E5E5E5] border border-[#E5E5E5] text-xs">
                    {(order.items || []).map((item) => (
                      <div key={item.id} className="p-3 flex items-center justify-between">
                        <div>
                          <p className="font-semibold">{item.partName}</p>
                          <p className="text-[#525252]">
                            {t('common_partNo')}: {item.partNumber || item.oemNumber || item.sku} &bull; {t('common_qty')}:{' '}
                            {item.quantity} &bull; {t('common_gst')}: {item.taxRate}%
                          </p>
                        </div>
                        <span className="font-bold">&#8377;{Number(item.lineTotal).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:justify-between gap-2 text-xs pt-1">
                    <span className="text-[#525252]">{t('dash_deliverTo')} {order.deliveryAddress}</span>
                    <span className="font-bold text-sm shrink-0">
                      {t('dash_grandTotal')} &#8377;{Number(order.grandTotal).toFixed(2)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'garage' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-tab-panel">
            <form onSubmit={handleAddVehicle} className="lg:col-span-5 border border-[#E5E5E5] p-5 space-y-3 self-start">
              <div className="flex items-center gap-2 border-b border-[#E5E5E5] pb-3">
                <Car className="w-4 h-4" />
                <h2 className="text-sm font-bold uppercase tracking-wider">{t('dash_addVehicleTitle')}</h2>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('dash_nicknameOpt')}</label>
                <input
                  type="text"
                  value={vehicleForm.nickname}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, nickname: e.target.value })}
                  className="pb-input"
                  placeholder={t('dash_nicknamePlaceholder')}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('dash_makeReq')}</label>
                  <input
                    type="text"
                    required
                    value={vehicleForm.make}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, make: e.target.value })}
                    className="pb-input"
                    placeholder="Toyota"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('dash_modelReq')}</label>
                  <input
                    type="text"
                    required
                    value={vehicleForm.model}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
                    className="pb-input"
                    placeholder="Innova Crysta"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('dash_yearReq')}</label>
                  <input
                    type="number"
                    required
                    min={1950}
                    max={2035}
                    value={vehicleForm.year}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, year: e.target.value })}
                    className="pb-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('dash_engine')}</label>
                  <input
                    type="text"
                    value={vehicleForm.engine}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, engine: e.target.value })}
                    className="pb-input"
                    placeholder="2.4L Diesel"
                  />
                </div>
              </div>
              <button type="submit" className="pb-btn-primary w-full gap-1.5">
                <Plus className="w-3.5 h-3.5" /> {t('dash_saveVehicle')}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {vehicles.length === 0 ? (
                <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-8 text-center text-xs text-[#525252]">
                  {t('dash_noVehicles')}
                </div>
              ) : (
                vehicles.map((v) => (
                  <div key={v.id} className="border border-[#E5E5E5] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-sm">
                        {v.make} {v.model} ({v.year})
                      </p>
                      <p className="text-[#525252]">
                        {v.nickname ? `${v.nickname} • ` : ''}{v.engine || t('dash_standardEngine')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/?make=${encodeURIComponent(v.make)}&model=${encodeURIComponent(v.model)}&year=${v.year}`}
                        className="pb-btn-primary py-1.5 px-3 text-xs"
                      >
                        {t('dash_findCompatParts')}
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/auth/vehicles/${v.id}`, { method: 'DELETE' });
                          await loadData();
                        }}
                        className="p-2 border border-[#E5E5E5] hover:border-black"
                        aria-label="Delete vehicle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'requests' && (
          <div className="space-y-3 pb-tab-panel">
            {partRequests.length === 0 ? (
              <div className="border border-[#E5E5E5] p-8 text-center space-y-3">
                <p className="text-xs text-[#525252]">{t('dash_noRequests')}</p>
                <Link to="/request-part" className="pb-btn-primary text-xs">
                  {t('dash_requestPartBtn')}
                </Link>
              </div>
            ) : (
              partRequests.map((req) => (
              <div key={req._id} className="border border-[#E5E5E5] p-4 flex flex-wrap justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono text-[#525252]">{req.requestNumber}</p>
                  <p className="text-sm font-bold mt-0.5">{req.partName}</p>
                  <p className="text-[#525252]">
                    {req.vehicleMake} {req.vehicleModel} ({req.vehicleYear})
                    {req.chassisNumber ? (
                      <>
                        {' '}
                        &bull; {t('dash_chassis')} <span className="font-mono">{req.chassisNumber}</span>
                      </>
                    ) : null}{' '}
                    &bull; {t('common_qty')}: {req.requiredQuantity}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-2 py-0.5 border border-black font-semibold uppercase text-[10px]">
                    {tStatus(req.status)}
                  </span>
                  {req.linkedProductId && (
                    <div className="mt-2">
                      <Link
                        to={`/parts/${req.linkedProductId._id || req.linkedProductId}`}
                        className="underline font-semibold"
                      >
                        {t('dash_orderSourced')}
                      </Link>
                    </div>
                  )}
                </div>
              </div>
              ))
            )}
          </div>
        )}

        {tab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-tab-panel">
            <form onSubmit={handleProfileSave} className="lg:col-span-6 border border-[#E5E5E5] p-6 space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider">{t('dash_primaryDetails')}</h2>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('dash_fullName')}</label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t('dash_address')}</label>
                <textarea
                  rows={3}
                  required
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  className="pb-input"
                />
              </div>
              <button type="submit" className="pb-btn-primary text-xs">
                {t('dash_savePrimary')}
              </button>
            </form>

            <div className="lg:col-span-6 space-y-6">
              {/* Saved Multiple Delivery Addresses */}
              <div className="border border-[#E5E5E5] p-6 space-y-4">
                <h2 className="text-sm font-bold uppercase tracking-wider">{t('dash_savedAddresses')}</h2>
                <form onSubmit={handleAddAddress} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={addressForm.label}
                      onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
                      className="pb-input"
                      placeholder={t('dash_addrLabelPlaceholder')}
                    />
                    <input
                      type="text"
                      value={addressForm.recipientName}
                      onChange={(e) => setAddressForm({ ...addressForm, recipientName: e.target.value })}
                      className="pb-input"
                      placeholder={t('dash_addrRecipientPlaceholder')}
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={addressForm.address}
                    onChange={(e) => setAddressForm({ ...addressForm, address: e.target.value })}
                    className="pb-input"
                    placeholder={t('dash_addrTextPlaceholder')}
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={addressForm.isDefault}
                      onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })}
                      className="accent-black"
                    />
                    <span>{t('dash_setPrimaryAddr')}</span>
                  </label>
                  <button type="submit" className="pb-btn-secondary text-xs">
                    {t('dash_addAddrBtn')}
                  </button>
                </form>

                {addresses.length > 0 && (
                  <div className="divide-y divide-[#E5E5E5] border-t border-[#E5E5E5] pt-2 text-xs">
                    {addresses.map((a) => (
                      <div key={a.id} className="py-2.5 flex justify-between gap-3">
                        <div>
                          <p className="font-bold">
                            {a.label} {a.isDefault && t('dash_defaultTag')}
                          </p>
                          <p className="text-[#525252]">{a.address}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/auth/addresses/${a.id}`, { method: 'DELETE' });
                            await loadData();
                          }}
                          className="p-1.5 border border-[#E5E5E5] hover:border-black self-start"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Change Password */}
              <form onSubmit={handleChangePassword} className="border border-[#E5E5E5] p-6 space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider">{t('dash_changePassTitle')}</h2>
                {user.authProvider === 'local' && (
                  <div>
                    <label className="block text-xs font-semibold mb-1">{t('dash_currPass')}</label>
                    <input
                      type="password"
                      required
                      value={passwordForm.currentPassword}
                      onChange={(e) =>
                        setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                      }
                      className="pb-input"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold mb-1">{t('dash_newPass')}</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                    className="pb-input"
                  />
                </div>
                <button type="submit" className="pb-btn-primary text-xs">
                  {t('dash_updatePass')}
                </button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
