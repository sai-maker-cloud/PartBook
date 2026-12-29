import React, { useEffect, useState } from 'react';
import { Camera, Plus, Trash2, Upload, X } from 'lucide-react';
import { adminApi } from '../api/adminClient';
import { formatFileSize, prepareProductImage } from '../utils/imageCompress';
import CameraCaptureModal from './CameraCaptureModal';

const CATEGORIES = [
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

export default function ProductFormModal({ open, initialProduct, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: '',
    partNumber: '',
    brand: '',
    category: CATEGORIES[0],
    description: '',
    price: '',
    taxRate: '',
    stock: 0,
    lowStockThreshold: 5,
    isActive: true
  });
  const [technicalSpecs, setTechnicalSpecs] = useState([{ key: 'Material', value: '' }]);
  const [compatibleVehicles, setCompatibleVehicles] = useState([
    { make: '', model: '', yearFrom: 2018, yearTo: 2025, engine: '' }
  ]);
  const [existingImages, setExistingImages] = useState([]);
  const [uploadFiles, setUploadFiles] = useState([]);
  const [uploadPreviews, setUploadPreviews] = useState([]);
  const [cameraImages, setCameraImages] = useState([]);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [optimizingCount, setOptimizingCount] = useState(0);
  const [optimizationNote, setOptimizationNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const urls = uploadFiles.map((file) => URL.createObjectURL(file));
    setUploadPreviews(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [uploadFiles]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setOptimizingCount(0);
    setOptimizationNote('');
    setUploadFiles([]);
    setCameraImages([]);
    if (initialProduct) {
      setForm({
        name: initialProduct.name || '',
        partNumber: initialProduct.partNumber || initialProduct.oemNumber || initialProduct.sku || '',
        brand: initialProduct.brand || '',
        category: initialProduct.category || CATEGORIES[0],
        description: initialProduct.description || '',
        price: initialProduct.price ?? '',
        taxRate: initialProduct.taxRate ?? '',
        stock: initialProduct.stock ?? 0,
        lowStockThreshold: initialProduct.lowStockThreshold ?? 5,
        isActive: initialProduct.isActive ?? true
      });
      setTechnicalSpecs(
        initialProduct.technicalSpecs?.length ? initialProduct.technicalSpecs : [{ key: '', value: '' }]
      );
      setCompatibleVehicles(
        initialProduct.compatibleVehicles?.length
          ? initialProduct.compatibleVehicles
          : [{ make: '', model: '', yearFrom: 2018, yearTo: 2025, engine: '' }]
      );
      setExistingImages(initialProduct.images || []);
    } else {
      setForm({
        name: '',
        partNumber: '',
        brand: '',
        category: CATEGORIES[0],
        description: '',
        price: '',
        taxRate: '',
        stock: 0,
        lowStockThreshold: 5,
        isActive: true
      });
      setTechnicalSpecs([{ key: 'Warranty', value: '12 Months' }]);
      setCompatibleVehicles([{ make: '', model: '', yearFrom: 2018, yearTo: 2025, engine: '' }]);
      setExistingImages([]);
    }
  }, [open, initialProduct]);

  if (!open) return null;

  const handleFilesAdded = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;
    setError('');

    const currentCount = existingImages.length + cameraImages.length + uploadFiles.length;
    const remainingSlots = Math.max(0, 6 - currentCount);
    if (remainingSlots === 0) {
      setError('Maximum 6 photos allowed per part. Remove a photo to add another.');
      return;
    }

    const slice = incoming.slice(0, remainingSlots);
    if (incoming.length > remainingSlots) {
      setError(`Only ${remainingSlots} more photo(s) can be added (max 6 per part).`);
    }

    setOptimizingCount((c) => c + slice.length);
    setOptimizationNote('');
    const prepared = [];
    const failures = [];
    const summaries = [];

    for (const file of slice) {
      try {
        const optimized = await prepareProductImage(file);
        prepared.push(optimized);
        if (optimized !== file) {
          summaries.push(`${formatFileSize(file.size)} → ${formatFileSize(optimized.size)}`);
        }
      } catch (err) {
        failures.push(err.message || `Failed to process "${file.name}".`);
      } finally {
        setOptimizingCount((c) => Math.max(0, c - 1));
      }
    }

    if (prepared.length > 0) {
      setUploadFiles((prev) => [...prev, ...prepared].slice(0, 6));
    }
    if (summaries.length > 0) {
      setOptimizationNote(
        `Auto-compressed ${summaries.length} photo${summaries.length > 1 ? 's' : ''} cleanly under 2 MB (${summaries.join(', ')}).`
      );
    }
    if (failures.length > 0) {
      setError(failures[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      const cleanSpecs = technicalSpecs.filter((s) => s.key.trim() && s.value.trim());
      const cleanVehicles = compatibleVehicles.filter((v) => v.make.trim() && v.model.trim());

      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('partNumber', form.partNumber);
      fd.append('brand', form.brand);
      fd.append('category', form.category);
      fd.append('description', form.description);
      fd.append('price', String(form.price));
      if (form.taxRate !== '' && form.taxRate !== null) fd.append('taxRate', String(form.taxRate));
      fd.append('stock', String(form.stock));
      fd.append('lowStockThreshold', String(form.lowStockThreshold));
      fd.append('isActive', String(form.isActive));
      fd.append('technicalSpecs', JSON.stringify(cleanSpecs));
      fd.append('compatibleVehicles', JSON.stringify(cleanVehicles));
      fd.append('existingImages', JSON.stringify(existingImages));
      fd.append('cameraImages', JSON.stringify(cameraImages));

      for (const file of uploadFiles) {
        fd.append('images', file);
      }

      let savedProduct = null;
      const isEdit = Boolean(initialProduct);
      if (isEdit) {
        const res = await adminApi(`/admin/products/${initialProduct._id}`, {
          method: 'PUT',
          body: fd,
          isFormData: true
        });
        savedProduct = res?.product || null;
      } else {
        const res = await adminApi('/admin/products', {
          method: 'POST',
          body: fd,
          isFormData: true
        });
        savedProduct = res?.product || null;
      }

      onSaved(savedProduct, isEdit);
      onClose();
    } catch (err) {
      if (Array.isArray(err.errors) && err.errors.length > 0) {
        const details = err.errors
          .map((item) => (item.path ? `${item.path}: ${item.message}` : item.message))
          .join(' | ');
        setError(`${err.message} (${details})`);
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-4 pb-modal-backdrop">
      <div className="w-full max-w-3xl bg-white border border-black max-h-[92vh] overflow-y-auto pb-modal-panel">
        <div className="px-6 py-4 bg-black text-white flex items-center justify-between sticky top-0 z-10">
          <h2 className="text-sm font-bold uppercase tracking-wider">
            {initialProduct
              ? `Edit Part — ${initialProduct.partNumber || initialProduct.oemNumber || initialProduct.sku}`
              : 'Add New Automobile Part'}
          </h2>
          <button type="button" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium pb-slide-down">{error}</div>}

          {/* Dual Photo Input Section */}
          <div className="border border-[#E5E5E5] p-4 bg-[#F8F9FA] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider">Product Photos (Dual Input)</p>
                <p className="text-[11px] text-[#525252]">
                  Capture a live photo via webcam/mobile camera OR drag-and-drop image files.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCameraModalOpen(true)}
                  className="pb-btn-primary py-1.5 px-3 gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" /> Live WebRTC Camera
                </button>
                <label className="pb-btn-secondary py-1.5 px-3 gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5" /> Device Camera
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      handleFilesAdded(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Drag and drop zone */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFilesAdded(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center border border-dashed p-5 cursor-pointer bg-white text-xs ${
                dragOver ? 'border-black bg-[#F8F9FA]' : 'border-[#A3A3A3]'
              }`}
            >
              <Upload className="w-5 h-5 mb-1.5" />
              <span>Drag &amp; drop product images here, or click to select files (JPEG/PNG/WEBP)</span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
                onChange={(e) => {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>

            {optimizingCount > 0 && (
              <p className="text-[11px] font-medium text-[#525252]">
                Compressing {optimizingCount} photo{optimizingCount > 1 ? 's' : ''} clearly under 2 MB...
              </p>
            )}
            {optimizingCount === 0 && optimizationNote && (
              <p className="text-[11px] font-medium text-emerald-700">
                {optimizationNote}
              </p>
            )}

            {/* Preview strip */}
            {(existingImages.length > 0 || cameraImages.length > 0 || uploadFiles.length > 0) && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 pt-2">
                {existingImages.map((img, idx) => (
                  <div key={`ex-${idx}`} className="relative border border-[#E5E5E5] bg-white aspect-square">
                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setExistingImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 bg-black text-white p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {cameraImages.map((src, idx) => (
                  <div key={`cam-${idx}`} className="relative border border-black bg-white aspect-square">
                    <img src={src} alt="Camera capture" className="w-full h-full object-cover" />
                    <span className="absolute bottom-0 left-0 right-0 bg-black text-white text-[9px] text-center">
                      CAMERA
                    </span>
                    <button
                      type="button"
                      onClick={() => setCameraImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 bg-black text-white p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {uploadPreviews.map((previewUrl, idx) => (
                  <div key={`up-${idx}`} className="relative border border-[#E5E5E5] bg-white aspect-square">
                    <img src={previewUrl} alt="" className="w-full h-full object-cover" />
                    {uploadFiles[idx] && (
                      <span className="absolute bottom-0 left-0 right-0 bg-black/75 text-white text-[9px] text-center py-0.5 font-mono">
                        {formatFileSize(uploadFiles[idx].size)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setUploadFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 bg-black text-white p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Core Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Part Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="pb-input"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Part Number *</label>
              <input
                type="text"
                required
                value={form.partNumber}
                onChange={(e) => setForm({ ...form, partNumber: e.target.value.toUpperCase() })}
                className="pb-input font-mono"
                placeholder="e.g. 04465-0K240"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Brand *</label>
              <input
                type="text"
                required
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="pb-input"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Price (INR) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Stock Qty *</label>
              <input
                type="number"
                min="0"
                required
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Low Stock Threshold</label>
              <input
                type="number"
                min="1"
                value={form.lowStockThreshold}
                onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Custom GST %</label>
              <input
                type="number"
                min="0"
                max="50"
                placeholder="Category default"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                className="pb-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Description *</label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="pb-input"
            />
          </div>

          {/* Technical Metadata Key-Value Builder */}
          <div className="border border-[#E5E5E5] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider">Technical Metadata</span>
              <button
                type="button"
                onClick={() => setTechnicalSpecs([...technicalSpecs, { key: '', value: '' }])}
                className="pb-btn-secondary py-1 px-2.5 text-[11px] gap-1"
              >
                <Plus className="w-3 h-3" /> Add Spec
              </button>
            </div>
            {technicalSpecs.map((spec, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Key (e.g. Dimensions)"
                  value={spec.key}
                  onChange={(e) => {
                    const next = [...technicalSpecs];
                    next[idx].key = e.target.value;
                    setTechnicalSpecs(next);
                  }}
                  className="pb-input"
                />
                <input
                  type="text"
                  placeholder="Value (e.g. 135 x 56 mm)"
                  value={spec.value}
                  onChange={(e) => {
                    const next = [...technicalSpecs];
                    next[idx].value = e.target.value;
                    setTechnicalSpecs(next);
                  }}
                  className="pb-input"
                />
                <button
                  type="button"
                  onClick={() => setTechnicalSpecs(technicalSpecs.filter((_, i) => i !== idx))}
                  className="p-2 border border-[#E5E5E5] hover:border-black self-end sm:self-auto shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Vehicle Compatibility Builder */}
          <div className="border border-[#E5E5E5] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider">Vehicle Compatibility</span>
              <button
                type="button"
                onClick={() =>
                  setCompatibleVehicles([
                    ...compatibleVehicles,
                    { make: '', model: '', yearFrom: 2018, yearTo: 2025, engine: '' }
                  ])
                }
                className="pb-btn-secondary py-1 px-2.5 text-[11px] gap-1"
              >
                <Plus className="w-3 h-3" /> Add Vehicle
              </button>
            </div>
            {compatibleVehicles.map((v, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-5 gap-2 border-b sm:border-b-0 border-[#F0F0F0] pb-2.5 sm:pb-0 last:border-b-0 last:pb-0">
                <input
                  type="text"
                  placeholder="Make"
                  value={v.make}
                  onChange={(e) => {
                    const next = [...compatibleVehicles];
                    next[idx].make = e.target.value;
                    setCompatibleVehicles(next);
                  }}
                  className="pb-input"
                />
                <input
                  type="text"
                  placeholder="Model"
                  value={v.model}
                  onChange={(e) => {
                    const next = [...compatibleVehicles];
                    next[idx].model = e.target.value;
                    setCompatibleVehicles(next);
                  }}
                  className="pb-input"
                />
                <input
                  type="number"
                  placeholder="From"
                  value={v.yearFrom}
                  onChange={(e) => {
                    const next = [...compatibleVehicles];
                    next[idx].yearFrom = Number(e.target.value);
                    setCompatibleVehicles(next);
                  }}
                  className="pb-input"
                />
                <input
                  type="number"
                  placeholder="To"
                  value={v.yearTo}
                  onChange={(e) => {
                    const next = [...compatibleVehicles];
                    next[idx].yearTo = Number(e.target.value);
                    setCompatibleVehicles(next);
                  }}
                  className="pb-input"
                />
                <div className="col-span-2 sm:col-span-1 flex gap-1">
                  <input
                    type="text"
                    placeholder="Engine"
                    value={v.engine}
                    onChange={(e) => {
                      const next = [...compatibleVehicles];
                      next[idx].engine = e.target.value;
                      setCompatibleVehicles(next);
                    }}
                    className="pb-input"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCompatibleVehicles(compatibleVehicles.filter((_, i) => i !== idx))
                    }
                    className="p-2 border border-[#E5E5E5] hover:border-black shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="accent-black"
            />
            <span>Active on User Storefront</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E5E5]">
            <button type="button" onClick={onClose} className="pb-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busy || optimizingCount > 0} className="pb-btn-primary">
              {optimizingCount > 0
                ? 'Optimizing Photos...'
                : busy
                  ? 'Saving Part...'
                  : initialProduct
                    ? 'Save Changes'
                    : 'Publish Part'}
            </button>
          </div>
        </form>
      </div>

      <CameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(dataUrl) => setCameraImages((prev) => [...prev, dataUrl])}
      />
    </div>
  );
}
