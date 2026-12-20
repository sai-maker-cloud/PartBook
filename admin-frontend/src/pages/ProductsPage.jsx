import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { adminApi } from '../api/adminClient';
import ProductFormModal from '../components/ProductFormModal';

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await adminApi(`/admin/products${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setProducts(res.items || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleToggleActive = async (product) => {
    setErrorMsg('');
    try {
      await adminApi(`/admin/products/${product._id}`, {
        method: 'PUT',
        body: { isActive: !product.isActive }
      });
      await loadProducts();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDelete = async (product) => {
    const partNo = product.partNumber || product.oemNumber || product.sku;
    if (!window.confirm(`Permanently delete ${product.name} (${partNo})?`)) return;
    setErrorMsg('');
    try {
      await adminApi(`/admin/products/${product._id}`, { method: 'DELETE' });
      await loadProducts();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Catalog Parts &amp; Camera Listing</h1>
          <p className="text-xs text-[#525252]">
            Add parts using live device camera capture or file upload, manage metadata, and toggle storefront visibility.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingProduct(null);
            setModalOpen(true);
          }}
          className="pb-btn-primary gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add New Part
        </button>
      </div>

      <div className="flex max-w-md">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search Part Number, Part Name, Brand..."
          className="pb-input"
        />
        <button type="button" onClick={loadProducts} className="pb-btn-primary px-3">
          <Search className="w-4 h-4" />
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium">{errorMsg}</div>
      )}

      {loading ? (
        <div className="border border-[#E5E5E5] h-48 bg-[#F8F9FA] animate-pulse" />
      ) : (
        <div className="border border-[#E5E5E5] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
                <th className="p-3">Part</th>
                <th className="p-3">Part Number</th>
                <th className="p-3">Category</th>
                <th className="p-3 text-right">Price</th>
                <th className="p-3 text-right">Stock</th>
                <th className="p-3">Visibility</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p._id} className="border-b border-[#E5E5E5] last:border-b-0">
                  <td className="p-3 flex items-center gap-3">
                    <img
                      src={p.images?.[0]?.url || 'https://placehold.co/80x80/F8F9FA/1A1A1A?text=PB'}
                      alt={p.name}
                      className="w-10 h-10 object-cover border border-[#E5E5E5]"
                    />
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-[#525252]">{p.brand}</p>
                    </div>
                  </td>
                  <td className="p-3 font-mono font-semibold">
                    {p.partNumber || p.oemNumber || p.sku}
                  </td>
                  <td className="p-3">{p.category}</td>
                  <td className="p-3 text-right font-semibold">&#8377;{Number(p.price).toFixed(2)}</td>
                  <td className="p-3 text-right font-bold">{p.stock}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(p)}
                      className={`px-2 py-0.5 border text-[10px] font-bold uppercase ${
                        p.isActive ? 'bg-black text-white border-black' : 'bg-white text-[#525252] border-[#A3A3A3]'
                      }`}
                    >
                      {p.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(p);
                        setModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-[#E5E5E5] hover:border-black"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-[#E5E5E5] hover:border-black"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {products.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#525252]">
                    No products listed yet. Click <strong>+ Add New Part</strong> to add your first real product.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <ProductFormModal
        open={modalOpen}
        initialProduct={editingProduct}
        onClose={() => setModalOpen(false)}
        onSaved={loadProducts}
      />
    </div>
  );
}
