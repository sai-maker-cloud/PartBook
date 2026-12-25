import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminClient';

export default function PartRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [editing, setEditing] = useState(null);
  const [status, setStatus] = useState('Reviewing');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const [reqRes, prodRes] = await Promise.all([
      adminApi('/admin/part-requests'),
      adminApi('/admin/products')
    ]);
    setRequests(reqRes.items || []);
    setProducts(prodRes.items || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openEditor = (req) => {
    setEditing(req);
    setStatus(req.status);
    setLinkedProductId(req.linkedProductId?._id || '');
    setAdminNotes(req.adminNotes || '');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi(`/admin/part-requests/${editing._id}/status`, {
        method: 'PATCH',
        body: {
          status,
          linkedProductId: linkedProductId || null,
          adminNotes
        }
      });
      setEditing(null);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-page-enter">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Unavailable Part Requests Manager</h1>
        <p className="text-xs text-[#525252]">
          Review custom sourcing requests. Setting status to &ldquo;Sourced &amp; Listed&rdquo; automatically emails the requesting user on Gmail.
        </p>
      </div>

      <div className="space-y-4">
        {requests.map((req) => (
          <div key={req._id} className="border border-[#E5E5E5] p-4 sm:p-5 flex flex-col sm:flex-row sm:justify-between gap-4 text-xs">
            <div className="space-y-1 max-w-2xl min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold">{req.requestNumber}</span>
                <span className="px-2 py-0.5 border border-black font-bold uppercase text-[10px]">
                  {req.status}
                </span>
              </div>
              <p className="text-base font-bold">{req.partName}</p>
              <p className="text-[#525252]">
                Vehicle: {req.vehicleMake} {req.vehicleModel} ({req.vehicleYear}) &bull; Chassis:{' '}
                <span className="font-mono">{req.chassisNumber || 'N/A'}</span> &bull; Qty:{' '}
                {req.requiredQuantity}
              </p>
              <p>{req.description}</p>
              <p className="text-[#525252]">
                Requested by: <strong>{req.userName}</strong> ({req.userEmail})
              </p>
              {req.referenceImage?.url && (
                <a
                  href={req.referenceImage.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block underline font-semibold mt-1"
                >
                  View Reference Photo &rarr;
                </a>
              )}
            </div>

            <div className="flex flex-col items-start sm:items-end justify-between shrink-0">
              <button type="button" onClick={() => openEditor(req)} className="pb-btn-primary">
                Update Status &amp; Notify
              </button>
              {req.linkedProductId && (
                <p className="text-[11px] text-[#525252] mt-2">
                  Linked Part No:{' '}
                  <strong className="text-black font-mono">
                    {req.linkedProductId.partNumber || req.linkedProductId.oemNumber || req.linkedProductId.sku}
                  </strong>
                </p>
              )}
            </div>
          </div>
        ))}
        {requests.length === 0 && (
          <div className="border border-[#E5E5E5] p-10 text-center text-xs text-[#525252]">
            No custom unavailable part requests yet.
          </div>
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 pb-modal-backdrop">
          <form onSubmit={handleSave} className="w-full max-w-md bg-white border border-black p-6 space-y-4 text-xs pb-modal-panel">
            <h2 className="text-sm font-bold uppercase">Update Request — {editing.requestNumber}</h2>
            <div>
              <label className="block font-semibold mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="pb-input">
                <option value="Pending">Pending</option>
                <option value="Reviewing">Reviewing</option>
                <option value="Sourced & Listed">Sourced &amp; Listed (Sends User Gmail)</option>
                <option value="Unavailable">Unavailable</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Link Listed Catalog Part</label>
              <select
                value={linkedProductId}
                onChange={(e) => setLinkedProductId(e.target.value)}
                className="pb-input"
              >
                <option value="">-- Optional --</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.partNumber || p.oemNumber || p.sku} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Admin Notes</label>
              <textarea
                rows={3}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                className="pb-input"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="pb-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="pb-btn-primary">
                {busy ? 'Saving...' : 'Save & Notify'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
