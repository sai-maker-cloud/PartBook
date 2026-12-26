import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, Wrench } from 'lucide-react';
import { apiRequest } from '../api/client';
import Header from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function RequestPartPage() {
  const { user, openAuthModal } = useAuth();
  const { t, tStatus } = useLanguage();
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
    <div className="min-h-screen bg-[#FAFAFA]">
      <Header />

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 pb-page-enter">
        <div className="lg:col-span-7 border border-[#E4E4E7] rounded-3xl bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3 border-b border-[#E4E4E7] pb-4 mb-5">
            <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] text-[#F97316] flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-black text-[#18181B]">{t('req_title')}</h1>
              <p className="text-xs text-[#52525B]">
                {t('req_subtitle')}
              </p>
            </div>
          </div>

          {msg && <div className="mb-4 p-3 border border-[#18181B] rounded-xl bg-[#FAFAFA] text-xs font-medium text-[#18181B] pb-slide-down">{msg}</div>}
          {error && <div className="mb-4 p-3 border border-[#F97316] rounded-xl bg-[#FFF7ED] text-xs font-medium text-[#18181B] pb-slide-down">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">{t('req_partName')}</label>
              <input
                type="text"
                required
                value={form.partName}
                onChange={(e) => setForm({ ...form, partName: e.target.value })}
                className="pb-input"
                placeholder={t('req_partPlaceholder')}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{t('req_make')}</label>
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
                <label className="block text-xs font-semibold mb-1">{t('req_model')}</label>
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
                <label className="block text-xs font-semibold mb-1">{t('req_year')}</label>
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
                <label className="block text-xs font-semibold mb-1">{t('req_chassis')}</label>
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
                <label className="block text-xs font-semibold mb-1">{t('req_qty')}</label>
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
              <label className="block text-xs font-semibold mb-1">{t('req_desc')}</label>
              <textarea
                rows={3}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="pb-input"
                placeholder={t('req_descPlaceholder')}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                {t('req_refPhoto')}
              </label>
              <label className="flex items-center justify-center gap-2 border border-dashed border-[#A3A3A3] p-4 bg-[#F8F9FA] cursor-pointer hover:border-black text-xs">
                <Upload className="w-4 h-4" />
                <span>{imageFile ? imageFile.name : t('req_attachPhoto')}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            <button type="submit" disabled={busy} className="pb-btn-primary w-full">
              {busy ? t('req_submitting') : user ? t('req_submitAuth') : t('req_submitGuest')}
            </button>
          </form>
        </div>

        {/* User's Submitted Requests */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider">{t('req_yourRequests')}</h2>
          {!user ? (
            <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-6 text-xs text-[#525252]">
              {t('req_signInHistory')}
            </div>
          ) : requests.length === 0 ? (
            <div className="border border-[#E5E5E5] bg-[#F8F9FA] p-6 text-xs text-[#525252]">
              {t('req_emptyHistory')}
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((req) => (
                <div key={req._id} className="border border-[#E4E4E7] hover:border-[#F97316] rounded-2xl bg-white p-4 text-xs space-y-2 pb-card-hover">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">{req.requestNumber}</span>
                    <span className="px-2 py-0.5 border border-black font-semibold uppercase text-[10px]">
                      {tStatus(req.status)}
                    </span>
                  </div>
                  <p className="text-sm font-bold">{req.partName}</p>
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
                  {req.adminNotes && (
                    <p className="p-2 bg-[#F8F9FA] border border-[#E5E5E5] text-[#1A1A1A]">
                      {t('req_adminNote')} {req.adminNotes}
                    </p>
                  )}
                  {req.linkedProductId && (
                    <Link
                      to={`/parts/${req.linkedProductId._id || req.linkedProductId}`}
                      className="inline-block underline font-semibold text-black"
                    >
                      {t('req_viewListed')}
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
