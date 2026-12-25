import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileSpreadsheet } from 'lucide-react';
import {
  adminApi,
  adminDownloadOrderReport,
  adminDownloadOrdersCsv
} from '../api/adminClient';
import OrderDetailModal from '../components/OrderDetailModal';

const STATUS_FILTERS = ['all', 'Pending', 'Confirmed', 'Packed', 'Shipped', 'Completed', 'Cancelled'];

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState(null);

  const loadOrders = useCallback(async () => {
    const res = await adminApi(`/admin/orders?status=${statusFilter}`);
    setOrders(res.orders || []);
  }, [statusFilter]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <div className="space-y-6 pb-page-enter">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Order Management &amp; Fulfillment</h1>
          <p className="text-xs text-[#525252]">
            Inspect customer orders, update fulfillment status with Gmail alerts, and download GST Order Reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => adminDownloadOrdersCsv()}
            className="pb-btn-secondary py-1.5 px-3 gap-1.5 mr-2"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export GST CSV
          </button>
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-semibold border transition-all duration-150 active:scale-[0.97] ${
                statusFilter === st
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-black border-[#E5E5E5] hover:border-black'
              }`}
            >
              {st === 'all' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      <div className="border border-[#E5E5E5] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
              <th className="p-3">Order / Invoice</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Items</th>
              <th className="p-3">Order Status</th>
              <th className="p-3">Payment</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((ord) => (
              <tr key={ord.id} className="border-b border-[#E5E5E5] last:border-b-0 pb-row-hover">
                <td className="p-3">
                  <p className="font-mono font-bold">{ord.orderNumber}</p>
                  <p className="text-[#525252]">{ord.invoiceNumber}</p>
                </td>
                <td className="p-3">
                  <p className="font-semibold">{ord.customerNameSnapshot}</p>
                  <p className="text-[#525252]">{ord.customerMobile}</p>
                </td>
                <td className="p-3">{ord.items?.length || 0} Part(s)</td>
                <td className="p-3">
                  <span className="px-2 py-0.5 border border-black text-[10px] font-bold uppercase">
                    {ord.status}
                  </span>
                </td>
                <td className="p-3">
                  <p className="font-semibold">{ord.paymentStatus}</p>
                  <p className="text-[10px] text-[#525252] mt-0.5">
                    {ord.isCod ? (
                      <span className="inline-block px-1.5 py-0.5 border border-black font-bold text-black uppercase">
                        COD
                      </span>
                    ) : (
                      ord.paymentMethodLabel || 'Online'
                    )}
                  </p>
                </td>
                <td className="p-3 text-right font-bold">&#8377;{Number(ord.grandTotal).toFixed(2)}</td>
                <td className="p-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => adminDownloadOrderReport(ord.id, ord.orderNumber)}
                    className="inline-flex items-center gap-1 px-2 py-1 border border-[#E5E5E5] hover:border-black"
                    title="Download PDF Order Report"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(ord)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-black text-white"
                  >
                    <Eye className="w-3.5 h-3.5" /> Manage
                  </button>
                </td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#525252]">
                  No orders matching this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdated={loadOrders}
      />
    </div>
  );
}
