import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminClient';

export default function ReturnsPage() {
  const [tickets, setTickets] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [editing, setEditing] = useState(null);
  const [nextStatus, setNextStatus] = useState('Approved');
  const [adminNotes, setAdminNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const loadTickets = useCallback(async () => {
    setErrorMsg('');
    try {
      const res = await adminApi('/admin/returns');
      setTickets(res.tickets || []);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const openReviewModal = (ticket, targetStatus) => {
    setEditing(ticket);
    setNextStatus(targetStatus || ticket.status);
    setAdminNotes(ticket.adminNotes || '');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    try {
      await adminApi(`/admin/returns/${editing.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, adminNotes }
      });
      setEditing(null);
      await loadTickets();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Return &amp; Replacement Tickets</h1>
        <p className="text-xs text-[#525252]">
          Review 7-day post-delivery defect return/replacement tickets and inspect mandatory customer proof photos.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium">{errorMsg}</div>
      )}

      <div className="border border-[#E5E5E5] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
              <th className="p-3">Ticket #</th>
              <th className="p-3">Order &amp; Customer</th>
              <th className="p-3">Defect Details &amp; Proof Photos</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id} className="border-b border-[#E5E5E5] last:border-b-0 align-top">
                <td className="p-3 font-mono font-bold whitespace-nowrap">{t.ticketNumber}</td>
                <td className="p-3 space-y-0.5">
                  <p className="font-mono font-semibold">{t.order?.orderNumber}</p>
                  {t.order?.customerNameSnapshot && (
                    <p className="font-medium">{t.order.customerNameSnapshot}</p>
                  )}
                  {t.order?.customerEmail && (
                    <p className="text-[11px] text-[#525252]">{t.order.customerEmail}</p>
                  )}
                  <p className="text-[11px] text-[#525252]">
                    Part: <strong className="text-black">{t.orderItem?.partName || 'Entire Order'}</strong>
                  </p>
                </td>
                <td className="p-3 space-y-1.5">
                  <p className="font-semibold uppercase">
                    {t.type}: {t.reason}
                  </p>
                  <p className="text-[#525252]">{t.description}</p>
                  {Array.isArray(t.evidenceUrls) && t.evidenceUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {t.evidenceUrls.map((url, idx) => (
                        <a
                          key={idx}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="group block text-center"
                          title={`Open defect proof photo #${idx + 1} in new tab`}
                        >
                          <img
                            src={url}
                            alt={`Defect proof #${idx + 1}`}
                            className="w-16 h-16 object-cover border border-[#E5E5E5] group-hover:border-black bg-[#F8F9FA]"
                          />
                          <span className="text-[10px] underline text-[#525252] group-hover:text-black">
                            Photo #{idx + 1}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                  {t.adminNotes && (
                    <p className="text-[11px] bg-[#F8F9FA] border border-[#E5E5E5] px-2 py-1">
                      Note: {t.adminNotes}
                    </p>
                  )}
                </td>
                <td className="p-3">
                  <span className="px-2 py-0.5 border border-black text-[10px] font-bold uppercase">
                    {t.status}
                  </span>
                </td>
                <td className="p-3 text-right space-x-1.5">
                  {['Approved', 'Rejected', 'Completed'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => openReviewModal(t, st)}
                      className="px-2 py-1 border border-[#E5E5E5] hover:border-black"
                    >
                      {st}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
            {tickets.length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-[#525252]">
                  No return or replacement tickets submitted.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="w-full max-w-md bg-white border border-black p-6 space-y-4 text-xs">
            <h2 className="text-sm font-bold uppercase">
              Review Ticket — {editing.ticketNumber}
            </h2>
            <div>
              <label className="block font-semibold mb-1">Status</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                className="pb-input"
              >
                <option value="Requested">Requested</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Resolution / Admin Notes</label>
              <textarea
                rows={3}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                className="pb-input"
                placeholder="Pickup scheduled / replacement dispatched / rejection reason..."
              />
              <p className="text-[11px] text-[#525252] mt-1">
                Changing the status automatically emails the customer with your resolution notes.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="pb-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="pb-btn-primary">
                {busy ? 'Saving...' : 'Save Resolution'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
