import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminClient';

const PRESET_CATEGORIES = [
  'Engine & Drivetrain',
  'Braking System',
  'Wheels & Alloys',
  'Suspension & Steering',
  'Electrical & Lighting',
  'Filters & Fluids',
  'Clutch & Transmission',
  'Body & Mirrors',
  'Cooling & HVAC',
  'Exhaust & Emissions',
  'Tools & Workshop'
];

export default function TaxConfigPage() {
  const [rates, setRates] = useState([]);
  const [form, setForm] = useState({ category: '', gstPercentage: 28, hsnCode: '8708' });
  const [msg, setMsg] = useState('');

  const loadRates = useCallback(async () => {
    const res = await adminApi('/admin/tax-rates');
    setRates(res.rates || []);
  }, []);

  useEffect(() => {
    loadRates();
  }, [loadRates]);

  const handleSave = async (e) => {
    e.preventDefault();
    await adminApi('/admin/tax-rates', {
      method: 'PUT',
      body: {
        category: form.category,
        gstPercentage: Number(form.gstPercentage),
        hsnCode: form.hsnCode
      }
    });
    setMsg(`Updated GST rate for ${form.category}`);
    await loadRates();
  };

  return (
    <div className="space-y-6 pb-page-enter">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight">GST Tax Rate Configuration</h1>
        <p className="text-xs text-[#525252]">
          Configure category-level GST percentages &amp; HSN codes for compliant B2B tax invoices.
        </p>
      </div>

      {msg && <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium pb-slide-down">{msg}</div>}

      <form onSubmit={handleSave} className="border border-[#E5E5E5] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold mb-1">Category</label>
          <input
            type="text"
            required
            list="pb-category-presets"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="pb-input"
            placeholder="Wheels & Alloys"
          />
          <datalist id="pb-category-presets">
            {PRESET_CATEGORIES.map((cat) => (
              <option key={cat} value={cat} />
            ))}
          </datalist>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">GST %</label>
          <input
            type="number"
            min="0"
            max="50"
            step="0.5"
            required
            value={form.gstPercentage}
            onChange={(e) => setForm({ ...form, gstPercentage: e.target.value })}
            className="pb-input"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">HSN Code</label>
          <input
            type="text"
            value={form.hsnCode}
            onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
            className="pb-input"
          />
        </div>
        <button type="submit" className="pb-btn-primary">
          Save GST Rate
        </button>
      </form>

      <div className="border border-[#E5E5E5] overflow-x-auto">
        <table className="w-full text-xs min-w-[420px]">
          <thead>
            <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
              <th className="p-3">Category</th>
              <th className="p-3">HSN Code</th>
              <th className="p-3 text-right">GST %</th>
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => (
              <tr
                key={r.id}
                onClick={() =>
                  setForm({
                    category: r.category,
                    gstPercentage: Number(r.gstPercentage),
                    hsnCode: r.hsnCode || ''
                  })
                }
                className="border-b border-[#E5E5E5] last:border-b-0 cursor-pointer hover:bg-[#F8F9FA]"
              >
                <td className="p-3 font-medium">{r.category}</td>
                <td className="p-3 font-mono">{r.hsnCode || '—'}</td>
                <td className="p-3 text-right font-bold">{Number(r.gstPercentage).toFixed(2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
