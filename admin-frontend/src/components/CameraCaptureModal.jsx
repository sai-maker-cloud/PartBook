import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, X } from 'lucide-react';

export default function CameraCaptureModal({ open, onClose, onCapture }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;

    let active = true;
    async function startCamera() {
      setError('');
      setSnapshot(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Browser camera API is unavailable in this context. Use mobile capture or file upload.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } }
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        setError(err.message || 'Unable to access camera device');
      }
    }

    startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const takePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const rawW = video.videoWidth || 1280;
    const rawH = video.videoHeight || 720;
    const scale = Math.min(1, 1600 / Math.max(rawW, rawH, 1));
    canvas.width = Math.max(1, Math.round(rawW * scale));
    canvas.height = Math.max(1, Math.round(rawH * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const maxBytes = 2 * 1024 * 1024;
    let dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    for (const q of [0.8, 0.72]) {
      const approxBytes = Math.ceil(((dataUrl.split(',')[1] || '').length * 3) / 4);
      if (approxBytes <= maxBytes) break;
      dataUrl = canvas.toDataURL('image/jpeg', q);
    }
    setSnapshot(dataUrl);
  };

  const confirmPhoto = () => {
    if (snapshot) {
      onCapture(snapshot);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 pb-modal-backdrop">
      <div className="w-full max-w-lg bg-white border border-black pb-modal-panel">
        <div className="px-5 py-3.5 bg-black text-white flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
            <Camera className="w-4 h-4" />
            <span>Live Camera Part Capture</span>
          </div>
          <button type="button" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error ? (
            <div className="p-4 border border-black bg-[#F8F9FA] text-xs">{error}</div>
          ) : snapshot ? (
            <img src={snapshot} alt="Captured part" className="w-full aspect-video object-cover border border-[#E5E5E5]" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full aspect-video object-cover border border-[#E5E5E5] bg-black"
            />
          )}

          <canvas ref={canvasRef} className="hidden" />

          <div className="flex justify-end gap-2">
            {snapshot ? (
              <>
                <button
                  type="button"
                  onClick={() => setSnapshot(null)}
                  className="pb-btn-secondary gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retake
                </button>
                <button type="button" onClick={confirmPhoto} className="pb-btn-primary">
                  Use Captured Photo
                </button>
              </>
            ) : (
              !error && (
                <button type="button" onClick={takePhoto} className="pb-btn-primary gap-1.5">
                  <Camera className="w-3.5 h-3.5" /> Capture Photo
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
