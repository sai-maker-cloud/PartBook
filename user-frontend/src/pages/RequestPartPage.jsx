import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, Wrench } from 'lucide-react';
import { apiRequest } from '../api/client';
import Header from '../components/Header';
import { useAuth } from '../context/AuthContext';

export default function RequestPartPage() {
  const { user, openAuthModal } = useAuth();
  const [form, setForm] = useState({
    partName: '',
    vehicleMake: '',
    vehicleModel: '',
    vehicleYear: '',
    chassisNumber: '',
    requiredQuantity: 1,
    description: ''
  });
  const [imageFile, setImageFile] = useState(null);
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const loadRequests = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest('/part-requests');
      setRequests(res.items || []);
    } catch {
      setRequests([]);
    }
  }, [user]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('login');
      return;
    }

    setBusy(true);
    setMsg('');
    setError('');
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
      if (imageFile) fd.append('referenceImage', imageFile);

      const res = await apiRequest('/part-requests', {
        method: 'POST',
        body: fd,
        isFormData: true
      });
      setMsg(res.message);
      setForm({
        partName: '',
        vehicleMake: '',
        vehicleModel: '',
        vehicleYear: '',
        chassisNumber: '',
        requiredQuantity: 1,
        description: ''
      });
      setImageFile(null);
      await loadRequests();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 border border-[#E5E5E5] p-6">
          <div className="flex items-center gap-2.5 border-b border-[#E5E5E5] pb-4 mb-5">
            <Wrench className="w-5 h-5" />
            <div>
              <h1 className="text-lg font-bold">Request an Unavailable Part</h1>
              <p className="text-xs text-[#525252]">
                Submit missing OEM or specialized parts. Our team receives an instant email alert and notifies your Gmail once sourced.
              </p>
            </div>
          </div>

          {msg && <div className="mb-4 p-3 border border-black bg-[#F8F9FA] text-xs font-medium">{msg}</div>}
          {error && <div className="mb-4 p-3 border border-black bg-white text-xs font-medium">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Part Name *</label>
              <input
                type="text"
                required
                value={form.partName}
                onChange={(e) => setForm({ ...form, partName: e.target.value })}
                className="pb-input"
                placeholder="e.g. ABS Wheel Speed Sensor Front Right"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Vehicle Make *</label>
                <input
                  type="text"
                  required
                  value={form.vehicleMake}
                  onChange={(e) => setForm({ ...form, vehicleMake: e.target.value })}
                  className="pb-input"
                  placeholder="Toyota"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Vehicle Model *</label>
                <input
                  type="text"
                  required
                  value={form.vehicleModel}
                  onChange={(e) => setForm({ ...form, vehicleModel: e.target.value })}
                  className="pb-input"
                  placeholder="Camry"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Model Year *</label>
                <input
                  type="text"
                  required
                  value={form.vehicleYear}
                  onChange={(e) => setForm({ ...form, vehicleYear: e.target.value })}
                  className="pb-input"
                  placeholder="2020"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Chassis Number (Optional)</label>
                <input
                  type="text"
                  maxLength={60}
                  value={form.chassisNumber}
                  onChange={(e) => setForm({ ...form, chassisNumber: e.target.value.toUpperCase() })}
                  className="pb-input font-mono"
                  placeholder="e.g. MA3FJEB1S00123456"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Required Quantity *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.requiredQuantity}
                  onChange={(e) => setForm({ ...form, requiredQuantity: e.target.value })}
                  className="pb-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Detailed Description *</label>
              <textarea
                rows={3}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="pb-input"
                placeholder="Include part markings, OEM code if known, connector pins, engine variant, or urgency..."
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Reference Photo (Optional)
              </label>
              <label className="flex items-center justify-center gap-2 border border-dashed border-[#A3A3A3] p-4 bg-[#F8F9FA] cursor-pointer hover:border-black text-xs">
                <Upload className="w-4 h-4" />
                <span>{imageFile ? imageFile.name : 'Click to attach part photo (JPEG, PNG, WEBP)'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            <button type="submit" disabled={busy} className="pb-btn-primary w-full">
              {busy ? 'Submitting Request...' : user ? 'Submit Part Sourcing Request' : 'Sign In to Submit Request'}
            </button>
          </form>
        </div>

        {/* User's Submitted Requests */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider">Your Part Requests</h2>
          {!user ? (
            <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-6 text-xs text-[#525252]">
              Sign in to view your custom sourcing request history.
            </div>
          ) : requests.length === 0 ? (
            <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-6 text-xs text-[#525252]">
              No unavailable part requests submitted yet.
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((req) => (
                <div key={req._id} className="border border-[#E5E5E5] p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">{req.requestNumber}</span>
                    <span className="px-2 py-0.5 border border-black font-semibold uppercase text-[10px]">
                      {req.status}
                    </span>
                  </div>
                  <p className="text-sm font-bold">{req.partName}</p>
                  <p className="text-[#525252]">
                    {req.vehicleMake} {req.vehicleModel} ({req.vehicleYear})
                    {req.chassisNumber ? (
                      <>
                        {' '}
                        &bull; Chassis: <span className="font-mono">{req.chassisNumber}</span>
                      </>
                    ) : null}{' '}
                    &bull; Qty: {req.requiredQuantity}
                  </p>
                  {req.adminNotes && (
                    <p className="p-2 bg-[#F8F9FA] border border-[#E5E5E5] text-[#1A1A1A]">
                      Admin Note: {req.adminNotes}
                    </p>
                  )}
                  {req.linkedProductId && (
                    <Link
                      to={`/parts/${req.linkedProductId._id || req.linkedProductId}`}
                      className="inline-block underline font-semibold text-black"
                    >
                      View Listed Part &rarr;
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
