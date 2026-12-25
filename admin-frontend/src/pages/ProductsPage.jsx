import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { adminApi } from '../api/adminClient';
import ProductFormModal from '../components/ProductFormModal';

const CATEGORY_OPTIONS = [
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

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const requestIdRef = useRef(0);

  const loadProducts = useCallback(async (searchOverride, categoryOverride, { silent = false } = {}) => {
    const query = (searchOverride !== undefined ? searchOverride : q).trim();
    const cat = categoryOverride !== undefined ? categoryOverride : categoryFilter;
    const requestId = ++requestIdRef.current;
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (cat) params.set('category', cat);
      const qs = params.toString();
      const res = await adminApi(`/admin/products${qs ? `?${qs}` : ''}`);
      if (requestId !== requestIdRef.current) return;
      setProducts(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setErrorMsg(err.message);
    } finally {
      if (!silent && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [q, categoryFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts(q, categoryFilter);
    }, 180);
    return () => clearTimeout(timer);
  }, [q, categoryFilter, loadProducts]);

  const handleProductSaved = async (savedProduct, isEdit) => {
    if (savedProduct?._id) {
      setProducts((prev) => {
        const filtered = prev.filter((item) => item._id !== savedProduct._id);
        return isEdit
          ? prev.map((item) => (item._id === savedProduct._id ? savedProduct : item))
          : [savedProduct, ...filtered];
      });
      setSuccessMsg(
        isEdit
          ? `Updated "${savedProduct.name}" (${savedProduct.partNumber || savedProduct.sku}).`
          : `Published "${savedProduct.name}" (${savedProduct.partNumber || savedProduct.sku}).`
      );
    } else {
      setSuccessMsg(isEdit ? 'Part updated successfully.' : 'Part published successfully.');
    }

    if (!isEdit && (q.trim() !== '' || categoryFilter !== '')) {
      setQ('');
      setCategoryFilter('');
      await loadProducts('', '', { silent: Boolean(savedProduct?._id) });
    } else {
      await loadProducts(isEdit ? q : '', isEdit ? categoryFilter : '', { silent: Boolean(savedProduct?._id) });
    }
  };

  const handleToggleActive = async (product) => {
    setErrorMsg('');
    setSuccessMsg('');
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
    setSuccessMsg('');
    try {
      await adminApi(`/admin/products/${product._id}`, { method: 'DELETE' });
      setSuccessMsg(`Deleted "${product.name}" (${partNo}).`);
      await loadProducts();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-6 pb-page-enter">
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
            setSuccessMsg('');
            setModalOpen(true);
          }}
          className="pb-btn-primary gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add New Part
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadProducts(q, categoryFilter);
          }}
          autoComplete="off"
          className="flex flex-1 min-w-[240px] max-w-md gap-1"
        >
          <div className="relative flex-1">
            <input
              type="search"
              name="pb_catalog_filter"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              data-lpignore="true"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search Part Number, Part Name, Brand..."
              className="pb-input pr-8"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#525252] hover:text-black"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button type="submit" className="pb-btn-primary px-3" aria-label="Search parts">
            <Search className="w-4 h-4" />
          </button>
        </form>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="pb-input w-full sm:w-56"
        >
          <option value="">All Categories</option>
          {CATEGORY_OPTIONS.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {successMsg && (
        <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium flex items-center justify-between gap-2">
          <span>{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss message">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => loadProducts()} className="underline font-semibold shrink-0">
            Retry
          </button>
        </div>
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
                      className="w-10 h-10 object-cover border border-[#E5E5E5] shrink-0"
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
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(p);
                        setSuccessMsg('');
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
                    {q.trim() || categoryFilter ? (
                      <>
                        No products match the active filter.{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setQ('');
                            setCategoryFilter('');
                          }}
                          className="underline text-black font-semibold"
                        >
                          Clear filters
                        </button>
                      </>
                    ) : (
                      <>
                        No products listed yet. Click <strong>+ Add New Part</strong> to add your first real product.
                      </>
                    )}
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
        onSaved={handleProductSaved}
      />
    </div>
  );
}
