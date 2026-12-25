import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { adminApi, adminDownloadOrderReport } from '../api/adminClient';

const STATUS_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Packed', 'Shipped', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Completed'],
  Completed: [],
  Cancelled: []
};

export default function OrderDetailModal({ order, onClose, onUpdated }) {
  const [status, setStatus] = useState(order?.status || 'Confirmed');
  const [courierName, setCourierName] = useState(order?.courierName || '');
  const [trackingNumber, setTrackingNumber] = useState(order?.trackingNumber || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (order) {
      setStatus(order.status || 'Confirmed');
      setCourierName(order.courierName || '');
      setTrackingNumber(order.trackingNumber || '');
      setError('');
    }
  }, [order]);

  if (!order) return null;

  const allowedNext = STATUS_TRANSITIONS[order.status] || [];

  const handleUpdate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await adminApi(`/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status, courierName, trackingNumber }
      });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 pb-modal-backdrop">
      <div className="w-full max-w-2xl bg-white border border-black max-h-[90vh] overflow-y-auto pb-modal-panel">
        <div className="px-6 py-4 bg-black text-white flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">{order.orderNumber}</h2>
            <p className="text-[11px] text-[#A3A3A3]">Invoice: {order.invoiceNumber}</p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          {error && <div className="p-3 border border-black bg-[#F8F9FA] font-medium pb-slide-down">{error}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-[#E5E5E5] p-3.5 bg-[#F8F9FA]">
              <p className="font-bold uppercase tracking-wider mb-1.5">Customer &amp; Delivery Address</p>
              <p className="font-semibold">{order.customerNameSnapshot}</p>
              <p className="text-[#525252]">{order.customerEmail}</p>
              <p className="text-[#525252]">Mobile: {order.customerMobile}</p>
              <p className="mt-1">{order.deliveryAddress}</p>
            </div>
            <div className="border border-[#E5E5E5] p-3.5 bg-[#F8F9FA]">
              <p className="font-bold uppercase tracking-wider mb-1.5">Payment &amp; Totals</p>
              <p>
                Payment Method: <strong>{order.paymentMethodLabel || (order.isCod ? 'Cash on Delivery' : 'Online')}</strong>
              </p>
              <p>Payment Status: <strong>{order.paymentStatus}</strong></p>
              <p>Subtotal: &#8377;{Number(order.subtotal).toFixed(2)}</p>
              <p>Tax (GST): &#8377;{Number(order.taxTotal).toFixed(2)}</p>
              <p className="font-bold text-sm mt-1">Grand Total: &#8377;{Number(order.grandTotal).toFixed(2)}</p>
            </div>
          </div>

          <div className="border border-[#E5E5E5]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
                  <th className="p-2.5">Part &amp; Metadata</th>
                  <th className="p-2.5 text-right">Qty</th>
                  <th className="p-2.5 text-right">Unit</th>
                  <th className="p-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {(order.items || []).map((item) => (
                  <tr key={item.id} className="border-b border-[#E5E5E5] last:border-b-0">
                    <td className="p-2.5">
                      <p className="font-semibold">{item.partName}</p>
                      <p className="text-[#525252]">
                        ID: {item.productMongoId} &bull; Part No: {item.partNumber || item.oemNumber || item.sku}
                      </p>
                    </td>
                    <td className="p-2.5 text-right">{item.quantity}</td>
                    <td className="p-2.5 text-right">&#8377;{Number(item.unitPrice).toFixed(2)}</td>
                    <td className="p-2.5 text-right font-semibold">&#8377;{Number(item.lineTotal).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-between items-center">
            <button
              type="button"
              onClick={() => adminDownloadOrderReport(order.id, order.orderNumber)}
              className="pb-btn-secondary gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF Order Report
            </button>
          </div>

          {allowedNext.length > 0 && (
            <form onSubmit={handleUpdate} className="border border-black p-4 bg-[#F8F9FA] space-y-3">
              <p className="font-bold uppercase tracking-wider">Update Fulfillment Status</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Next Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="pb-input"
                  >
                    <option value={order.status}>{order.status} (Current)</option>
                    {allowedNext.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Courier Name</label>
                  <input
                    type="text"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    className="pb-input"
                    placeholder="Delhivery / BlueDart"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tracking Number</label>
                  <input
                    type="text"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    className="pb-input"
                    placeholder="AWB123456789"
                  />
                </div>
              </div>
              {order.isCod && status === 'Completed' && order.paymentStatus !== 'Paid' && (
                <p className="text-[11px] font-semibold border border-black bg-white p-2">
                  Marking this COD order as Completed records cash as collected (Paid) and emails the final Paid PDF invoice.
                </p>
              )}
              {status === 'Cancelled' && order.isCod && order.status !== 'Pending' && (
                <p className="text-[11px] font-medium">
                  Note: Cancelling this COD order before shipping automatically restores ordered units back into MongoDB stock (no online refund required).
                </p>
              )}
              {status === 'Cancelled' && !order.isCod && order.paymentStatus === 'Paid' && (
                <p className="text-[11px] font-medium">
                  Note: Cancelling before shipping automatically restores ordered units back into MongoDB stock.
                </p>
              )}
              <button type="submit" disabled={busy} className="pb-btn-primary">
                {busy ? 'Updating Order & Sending Email...' : 'Save Status Update'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
