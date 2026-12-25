import React, { useState } from 'react';
import { X } from 'lucide-react';
import { adminApi } from '../api/adminClient';

export default function RestockModal({ product, onClose, onRestocked }) {
  const [addQuantity, setAddQuantity] = useState(10);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!product) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await adminApi(`/admin/products/${product._id}/restock`, {
        method: 'POST',
        body: { addQuantity: Number(addQuantity), note }
      });
      onRestocked();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 pb-modal-backdrop">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white border border-black p-6 space-y-4 pb-modal-panel">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
          <h2 className="text-sm font-bold uppercase">Restock Part Inventory</h2>
          <button type="button" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs bg-[#F8F9FA] border border-[#E5E5E5] p-3">
          <p className="font-bold">{product.name}</p>
          <p className="text-[#525252] mt-0.5">
            Part No: <span className="font-mono">{product.partNumber || product.oemNumber || product.sku}</span> &bull; Current Stock: <strong className="text-black">{product.stock}</strong>
          </p>
        </div>

        {error && <p className="text-xs border border-black p-2 pb-slide-down">{error}</p>}

        <div>
          <label className="block text-xs font-semibold mb-1">Units to Add *</label>
          <input
            type="number"
            min={1}
            required
            value={addQuantity}
            onChange={(e) => setAddQuantity(e.target.value)}
            className="pb-input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Restock Note / Supplier Batch</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="pb-input"
            placeholder="e.g. Received supplier PO #4421"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="pb-btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="pb-btn-primary">
            {busy ? 'Updating...' : `Add +${addQuantity} Units`}
          </button>
        </div>
      </form>
    </div>
  );
}
