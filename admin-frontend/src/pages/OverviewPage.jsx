import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../api/adminClient';

export default function OverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminApi('/admin/overview')
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="border border-[#E5E5E5] h-48 pb-skeleton" />;
  }

  const kpis = data?.kpis || {};
  const cards = [
    { label: 'Total Paid Revenue', value: `₹${Number(kpis.totalRevenue || 0).toLocaleString('en-IN')}` },
    { label: 'Total Orders', value: kpis.totalOrders ?? 0, link: '/orders' },
    { label: 'Listed Products', value: kpis.totalProducts ?? 0, link: '/products' },
    { label: 'Verified Users', value: kpis.verifiedUsers ?? 0, link: '/users' },
    { label: 'Low-Stock Parts (<5)', value: kpis.lowStockParts ?? 0, link: '/inventory' },
    { label: 'Pending Part Requests', value: kpis.pendingPartRequests ?? 0, link: '/part-requests' }
  ];

  return (
    <div className="space-y-8 pb-page-enter">
      <div className="border-b border-[#E5E5E5] pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Operations Overview</h1>
          <p className="text-xs text-[#525252]">Real-time telemetry across MySQL orders and MongoDB inventory</p>
        </div>
        <Link to="/products" className="pb-btn-primary">
          + List Part (Camera / Upload)
        </Link>
      </div>

      {/* Monochrome KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-stagger-grid">
        {cards.map((card) => (
          <div key={card.label} className="border border-[#E5E5E5] hover:border-black p-5 bg-[#F8F9FA] pb-card-hover">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#525252]">
              {card.label}
            </p>
            <p className="text-3xl font-bold mt-2 text-black">{card.value}</p>
            {card.link && (
              <Link to={card.link} className="inline-block mt-2 text-[11px] font-semibold underline">
                Manage &rarr;
              </Link>
            )}
          </div>
        ))}
      </div>

      {/* Recent Orders */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold uppercase tracking-wider">Recent Orders</h2>
          <Link to="/orders" className="text-xs underline font-semibold">
            View All Orders &rarr;
          </Link>
        </div>
        <div className="border border-[#E5E5E5] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
                <th className="p-3">Order #</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Status</th>
                <th className="p-3">Payment</th>
                <th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recentOrders || []).map((ord) => (
                <tr key={ord.id} className="border-b border-[#E5E5E5] last:border-b-0 pb-row-hover">
                  <td className="p-3 font-mono font-semibold">{ord.orderNumber}</td>
                  <td className="p-3">{ord.customerNameSnapshot}</td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 border border-black text-[10px] font-bold uppercase">
                      {ord.status}
                    </span>
                  </td>
                  <td className="p-3">{ord.paymentStatus}</td>
                  <td className="p-3 text-right font-semibold">
                    &#8377;{Number(ord.grandTotal).toFixed(2)}
                  </td>
                </tr>
              ))}
              {(!data?.recentOrders || data.recentOrders.length === 0) && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[#525252]">
                    No orders recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
