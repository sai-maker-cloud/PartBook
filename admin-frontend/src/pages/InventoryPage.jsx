import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { adminApi } from '../api/adminClient';
import RestockModal from '../components/RestockModal';

export default function InventoryPage() {
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [restockTarget, setRestockTarget] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = useCallback(async () => {
    setErrorMsg('');
    try {
      const [prodRes, histRes] = await Promise.all([
        adminApi(`/admin/products${lowStockOnly ? '?lowStockOnly=true' : ''}`),
        adminApi('/admin/stock-history')
      ]);
      setProducts(Array.isArray(prodRes?.items) ? prodRes.items : []);
      setHistory(Array.isArray(histRes?.items) ? histRes.items : []);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, [lowStockOnly]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-8 pb-page-enter">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dynamic Inventory &amp; Restock</h1>
          <p className="text-xs text-[#525252]">
            Automatic atomic deductions on order confirmation, low-stock highlights (&lt; 5 units), and full restock ledger.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer border border-black px-3 py-2">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
            className="accent-black"
          />
          <span>Show Low-Stock Only</span>
        </label>
      </div>

      {errorMsg && (
        <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium flex items-center justify-between gap-2 pb-slide-down">
          <span>{errorMsg}</span>
          <button type="button" onClick={loadData} className="underline font-semibold shrink-0">
            Retry
          </button>
        </div>
      )}

      <div className="border border-[#E5E5E5] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
              <th className="p-3">Part Number</th>
              <th className="p-3">Part Name</th>
              <th className="p-3 text-right">Threshold</th>
              <th className="p-3 text-right">Remaining Stock</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Restock</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const threshold = p.lowStockThreshold || 5;
              const isLow = p.stock < threshold;
              return (
                <tr
                  key={p._id}
                  className={`border-b border-[#E5E5E5] last:border-b-0 pb-row-hover ${isLow ? 'bg-[#F8F9FA]' : ''}`}
                >
                  <td className="p-3 font-mono font-semibold">
                    {p.partNumber || p.oemNumber || p.sku}
                  </td>
                  <td className="p-3 font-medium">{p.name}</td>
                  <td className="p-3 text-right">{threshold}</td>
                  <td className="p-3 text-right font-bold text-sm">{p.stock}</td>
                  <td className="p-3">
                    {p.stock <= 0 ? (
                      <span className="px-2 py-0.5 border border-[#A3A3A3] text-[#525252] text-[10px] font-bold uppercase">
                        Out of Stock
                      </span>
                    ) : isLow ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-black bg-white text-[10px] font-bold uppercase">
                        <AlertTriangle className="w-3 h-3" /> Low Stock
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-black text-white text-[10px] font-bold uppercase">
                        Healthy
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      type="button"
                      onClick={() => setRestockTarget(p)}
                      className="pb-btn-primary py-1 px-3 gap-1"
                    >
                      <Plus className="w-3 h-3" /> Restock
                    </button>
                  </td>
                </tr>
              );
            })}
            {products.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#525252]">
                  No inventory items yet. Add products under <strong>Parts &amp; Camera Add</strong>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Stock Movement Ledger */}
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider mb-3">Recent Stock History (MongoDB)</h2>
        <div className="border border-[#E5E5E5] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
                <th className="p-2.5">Timestamp</th>
                <th className="p-2.5">Part Number</th>
                <th className="p-2.5">Event</th>
                <th className="p-2.5 text-right">Delta</th>
                <th className="p-2.5 text-right">Before &rarr; After</th>
                <th className="p-2.5">Note</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h._id} className="border-b border-[#E5E5E5] last:border-b-0">
                  <td className="p-2.5 text-[#525252]">{new Date(h.createdAt).toLocaleString()}</td>
                  <td className="p-2.5 font-mono">{h.partNumber || h.sku}</td>
                  <td className="p-2.5 uppercase font-semibold text-[10px]">{h.changeType}</td>
                  <td className="p-2.5 text-right font-bold">
                    {h.quantityDelta > 0 ? `+${h.quantityDelta}` : h.quantityDelta}
                  </td>
                  <td className="p-2.5 text-right">
                    {h.previousStock} &rarr; <strong>{h.newStock}</strong>
                  </td>
                  <td className="p-2.5 text-[#525252]">{h.note}</td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#525252]">
                    No stock movement records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <RestockModal
        product={restockTarget}
        onClose={() => setRestockTarget(null)}
        onRestocked={loadData}
      />
    </div>
  );
}
