import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, Download, Mail, Plus, RefreshCw, RotateCcw, Trash2, Upload, XCircle } from 'lucide-react';
import { apiRequest, downloadPdfReport } from '../api/client';
import Header from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const TRACKING_STEPS = ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Completed'];

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, openAuthModal, updateProfile } = useAuth();
  const { refreshCart } = useCart();

  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [partRequests, setPartRequests] = useState([]);
  const [returns, setReturns] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);

  const [returnTargetOrder, setReturnTargetOrder] = useState(null);
  const [returnForm, setReturnForm] = useState({
    type: 'replacement',
    reason: 'Damaged part on arrival',
    description: ''
  });
  const [returnEvidenceFiles, setReturnEvidenceFiles] = useState([]);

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
      const [ordRes, reqRes, retRes, vehRes, addrRes] = await Promise.all([
        apiRequest('/orders'),
        apiRequest('/part-requests'),
        apiRequest('/returns'),
        apiRequest('/auth/vehicles'),
        apiRequest('/auth/addresses')
      ]);
      setOrders(ordRes.orders || []);
      setPartRequests(reqRes.items || []);
      setReturns(retRes.tickets || []);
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

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    setFeedback('');
    try {
      const fd = new FormData();
      fd.append('orderId', String(returnTargetOrder.id));
      fd.append('type', returnForm.type);
      fd.append('reason', returnForm.reason);
      fd.append('description', returnForm.description);
      for (const file of returnEvidenceFiles) {
        fd.append('evidence', file);
      }

      await apiRequest('/returns', {
        method: 'POST',
        body: fd,
        isFormData: true
      });
      setReturnTargetOrder(null);
      setReturnForm({ type: 'replacement', reason: 'Damaged part on arrival', description: '' });
      setReturnEvidenceFiles([]);
      setFeedback('Return / replacement ticket submitted with evidence.');
      await loadData();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleCancelOrder = async (order) => {
    if (!window.confirm(`Cancel order ${order.orderNumber} and restore stock/refund?`)) return;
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
      setFeedback('Profile and Address saved.');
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
      setFeedback('Vehicle saved to My Garage.');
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
      setFeedback('Address added.');
      await loadData();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-white">
        <Header />
        <main className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="text-xl font-bold">Customer Account Dashboard</h1>
          <p className="text-xs text-[#525252]">
            Sign in to track live orders, download Order Reports, save garage vehicles, and manage requests.
          </p>
          <button type="button" onClick={() => openAuthModal('login')} className="pb-btn-primary text-xs">
            Sign In
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E5] pb-5 mb-6">
          <div>
            <h1 className="text-2xl font-bold">{user.fullName}</h1>
            <p className="text-xs text-[#525252]">
              {user.email} &bull; {user.maskedMobile || 'Mobile not set'} &bull;{' '}
              {user.isVerified ? 'OTP Verified Account' : 'OTP Pending'}
            </p>
          </div>
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-2 w-full sm:w-auto pb-1 sm:pb-0">
            {[
              { id: 'orders', label: `Orders (${orders.length})` },
              { id: 'garage', label: `My Garage (${vehicles.length})` },
              { id: 'requests', label: `Part Requests (${partRequests.length})` },
              { id: 'returns', label: `Returns (${returns.length})` },
              { id: 'profile', label: 'Profile & Security' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 text-xs font-semibold border whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-black border-[#E5E5E5] hover:border-black'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div className="mb-5 p-3 border border-black bg-[#F8F9FA] text-xs font-medium">
            {feedback}
          </div>
        )}

        {tab === 'orders' && (
          <div className="space-y-4">
            {loading ? (
              <div className="border border-[#E5E5E5] h-40 bg-[#F8F9FA] animate-pulse" />
            ) : orders.length === 0 ? (
              <div className="border border-[#E5E5E5] p-10 text-center text-xs text-[#525252]">
                No orders yet. <Link to="/" className="underline text-black font-semibold">Browse automobile parts</Link>.
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="border border-[#E5E5E5] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-3">
                    <div>
                      <p className="text-sm font-bold">
                        {order.orderNumber}{' '}
                        <span className="text-xs font-normal text-[#525252]">
                          ({order.invoiceNumber})
                        </span>
                      </p>
                      <p className="text-[11px] text-[#525252]">
                        Placed: {new Date(order.createdAt).toLocaleString()} &bull; Payment: {order.paymentStatus}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 text-[11px] font-bold uppercase border border-black bg-[#F8F9FA]">
                        {order.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => downloadPdfReport(order.id, order.orderNumber)}
                        className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> Order Report PDF
                      </button>
                      {order.paymentStatus === 'Paid' && (
                        <button
                          type="button"
                          onClick={() => handleResendOrderEmail(order.id)}
                          className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5" /> Email PDF
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleReorder(order.id)}
                        className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Reorder
                      </button>
                      {['Pending', 'Confirmed'].includes(order.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelOrder(order)}
                          className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                      {order.status === 'Completed' && (
                        <button
                          type="button"
                          onClick={() => setReturnTargetOrder(order)}
                          className="pb-btn-secondary py-1.5 px-3 text-xs gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Return / Replace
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
                            className={`py-1.5 border ${
                              done
                                ? 'bg-black text-white border-black font-semibold'
                                : 'bg-[#F8F9FA] text-[#A3A3A3] border-[#E5E5E5]'
                            }`}
                          >
                            {st}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {order.trackingNumber && (
                    <p className="text-xs bg-[#F8F9FA] border border-[#E5E5E5] p-2.5">
                      Tracking: <strong>{order.courierName || 'Courier'}</strong> —{' '}
                      <span className="font-mono">{order.trackingNumber}</span>
                    </p>
                  )}

                  <div className="divide-y divide-[#E5E5E5] border border-[#E5E5E5] text-xs">
                    {(order.items || []).map((item) => (
                      <div key={item.id} className="p-3 flex items-center justify-between">
                        <div>
                          <p className="font-semibold">{item.partName}</p>
                          <p className="text-[#525252]">
                            SKU: {item.sku} &bull; Qty: {item.quantity} &bull; GST: {item.taxRate}%
                          </p>
                        </div>
                        <span className="font-bold">&#8377;{Number(item.lineTotal).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:justify-between gap-2 text-xs pt-1">
                    <span className="text-[#525252]">Deliver to: {order.deliveryAddress}</span>
                    <span className="font-bold text-sm shrink-0">
                      Grand Total: &#8377;{Number(order.grandTotal).toFixed(2)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'garage' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form onSubmit={handleAddVehicle} className="lg:col-span-5 border border-[#E5E5E5] p-5 space-y-3 self-start">
              <div className="flex items-center gap-2 border-b border-[#E5E5E5] pb-3">
                <Car className="w-4 h-4" />
                <h2 className="text-sm font-bold uppercase tracking-wider">Add Vehicle to My Garage</h2>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Nickname (Optional)</label>
                <input
                  type="text"
                  value={vehicleForm.nickname}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, nickname: e.target.value })}
                  className="pb-input"
                  placeholder="Fleet Van #1 / Customer Bay 3"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">Make *</label>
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
                  <label className="block text-xs font-semibold mb-1">Model *</label>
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
                  <label className="block text-xs font-semibold mb-1">Year *</label>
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
                  <label className="block text-xs font-semibold mb-1">Engine</label>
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
                <Plus className="w-3.5 h-3.5" /> Save Vehicle
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {vehicles.length === 0 ? (
                <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-8 text-center text-xs text-[#525252]">
                  No vehicles saved yet. Add a vehicle for one-click compatible parts filtering.
                </div>
              ) : (
                vehicles.map((v) => (
                  <div key={v.id} className="border border-[#E5E5E5] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-sm">
                        {v.make} {v.model} ({v.year})
                      </p>
                      <p className="text-[#525252]">
                        {v.nickname ? `${v.nickname} • ` : ''}{v.engine || 'Standard engine'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/?make=${encodeURIComponent(v.make)}&model=${encodeURIComponent(v.model)}&year=${v.year}`}
                        className="pb-btn-primary py-1.5 px-3 text-xs"
                      >
                        Find Compatible Parts &rarr;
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
          <div className="space-y-3">
            {partRequests.length === 0 ? (
              <div className="border border-[#E5E5E5] p-8 text-center space-y-3">
                <p className="text-xs text-[#525252]">No unavailable part requests submitted yet.</p>
                <Link to="/request-part" className="pb-btn-primary text-xs">
                  Request a Part
                </Link>
              </div>
            ) : (
              partRequests.map((req) => (
              <div key={req._id} className="border border-[#E5E5E5] p-4 flex flex-wrap justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono text-[#525252]">{req.requestNumber}</p>
                  <p className="text-sm font-bold mt-0.5">{req.partName}</p>
                  <p className="text-[#525252]">
                    {req.vehicleMake} {req.vehicleModel} ({req.vehicleYear}) &bull; Qty: {req.requiredQuantity}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-2 py-0.5 border border-black font-semibold uppercase text-[10px]">
                    {req.status}
                  </span>
                  {req.linkedProductId && (
                    <div className="mt-2">
                      <Link
                        to={`/parts/${req.linkedProductId._id || req.linkedProductId}`}
                        className="underline font-semibold"
                      >
                        Order Sourced Part &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              </div>
              ))
            )}
          </div>
        )}

        {tab === 'returns' && (
          <div className="space-y-3">
            {returns.length === 0 ? (
              <p className="text-xs text-[#525252] border border-[#E5E5E5] p-8 text-center">
                No return or replacement tickets raised.
              </p>
            ) : (
              returns.map((t) => (
                <div key={t.id} className="border border-[#E5E5E5] p-4 text-xs flex justify-between items-start">
                  <div>
                    <p className="font-mono font-semibold">{t.ticketNumber}</p>
                    <p className="font-bold mt-1">
                      {t.type.toUpperCase()} — {t.reason}
                    </p>
                    <p className="text-[#525252] mt-1">{t.description}</p>
                    {Array.isArray(t.evidenceUrls) && t.evidenceUrls.length > 0 && (
                      <div className="flex gap-2 mt-2">
                        {t.evidenceUrls.map((url, idx) => (
                          <a key={idx} href={url} target="_blank" rel="noreferrer" className="underline">
                            Evidence #{idx + 1}
                          </a>
                        ))}
                      </div>
                    )}
                    {t.adminNotes && <p className="mt-2 p-2 bg-[#F8F9FA] border border-[#E5E5E5]">Admin: {t.adminNotes}</p>}
                  </div>
                  <span className="px-2 py-0.5 border border-black font-semibold uppercase text-[10px]">
                    {t.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form onSubmit={handleProfileSave} className="lg:col-span-6 border border-[#E5E5E5] p-6 space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider">Primary Account &amp; Address Details</h2>
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Address</label>
                <textarea
                  rows={3}
                  required
                  value={profileForm.address}
                  onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                  className="pb-input"
                />
              </div>
              <button type="submit" className="pb-btn-primary text-xs">
                Save Primary Details
              </button>
            </form>

            <div className="lg:col-span-6 space-y-6">
              {/* Saved Multiple Delivery Addresses */}
              <div className="border border-[#E5E5E5] p-6 space-y-4">
                <h2 className="text-sm font-bold uppercase tracking-wider">Saved Delivery Addresses</h2>
                <form onSubmit={handleAddAddress} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={addressForm.label}
                      onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
                      className="pb-input"
                      placeholder="Label (e.g. Home, Work)"
                    />
                    <input
                      type="text"
                      value={addressForm.recipientName}
                      onChange={(e) => setAddressForm({ ...addressForm, recipientName: e.target.value })}
                      className="pb-input"
                      placeholder="Recipient Name (Optional)"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={addressForm.address}
                    onChange={(e) => setAddressForm({ ...addressForm, address: e.target.value })}
                    className="pb-input"
                    placeholder="Complete street address, city, PIN"
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={addressForm.isDefault}
                      onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })}
                      className="accent-black"
                    />
                    <span>Set as primary address</span>
                  </label>
                  <button type="submit" className="pb-btn-secondary text-xs">
                    + Add Delivery Address
                  </button>
                </form>

                {addresses.length > 0 && (
                  <div className="divide-y divide-[#E5E5E5] border-t border-[#E5E5E5] pt-2 text-xs">
                    {addresses.map((a) => (
                      <div key={a.id} className="py-2.5 flex justify-between gap-3">
                        <div>
                          <p className="font-bold">
                            {a.label} {a.isDefault && '(Default)'}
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
                <h2 className="text-sm font-bold uppercase tracking-wider">Change Account Password</h2>
                {user.authProvider === 'local' && (
                  <div>
                    <label className="block text-xs font-semibold mb-1">Current Password</label>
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
                  <label className="block text-xs font-semibold mb-1">New Password (Min 8 chars)</label>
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
                  Update Password
                </button>
              </form>
            </div>
          </div>
        )}

        {returnTargetOrder && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <form
              onSubmit={handleReturnSubmit}
              className="w-full max-w-md bg-white border border-black p-6 space-y-4"
            >
              <h2 className="text-sm font-bold uppercase">
                Return / Replacement ({returnTargetOrder.orderNumber})
              </h2>
              <p className="text-xs text-[#525252]">
                Eligible within 7 days of order completion for damaged or incorrect parts.
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">Request Type</label>
                <select
                  value={returnForm.type}
                  onChange={(e) => setReturnForm({ ...returnForm, type: e.target.value })}
                  className="pb-input"
                >
                  <option value="replacement">Replacement</option>
                  <option value="return">Return &amp; Refund</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Reason</label>
                <input
                  type="text"
                  required
                  value={returnForm.reason}
                  onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Issue Description</label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={returnForm.description}
                  onChange={(e) => setReturnForm({ ...returnForm, description: e.target.value })}
                  className="pb-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Damage / Wrong-Part Photos (Up to 4)
                </label>
                <label className="flex items-center justify-center gap-2 border border-dashed border-[#A3A3A3] p-3 bg-[#F8F9FA] cursor-pointer hover:border-black text-xs">
                  <Upload className="w-4 h-4" />
                  <span>
                    {returnEvidenceFiles.length > 0
                      ? `${returnEvidenceFiles.length} file(s) selected`
                      : 'Attach evidence photos (JPEG/PNG/WEBP)'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setReturnEvidenceFiles(Array.from(e.target.files || []).slice(0, 4))}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReturnTargetOrder(null);
                    setReturnEvidenceFiles([]);
                  }}
                  className="pb-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="pb-btn-primary text-xs">
                  Submit Ticket
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
