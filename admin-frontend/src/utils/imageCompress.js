const DIRECT_ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
export const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024; // Strict 2 MB ceiling

// Start high-resolution & high-quality for crisp text/labels, stepping down only if still > 2 MB
const COMPRESSION_STEPS = [
  { maxDimension: 2048, quality: 0.9 },
  { maxDimension: 2048, quality: 0.82 },
  { maxDimension: 1600, quality: 0.84 },
  { maxDimension: 1600, quality: 0.76 },
  { maxDimension: 1280, quality: 0.74 },
  { maxDimension: 1024, quality: 0.68 }
];

export function formatFileSize(bytes) {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe >= 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(safe >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  }
  return `${Math.max(1, Math.round(safe / 1024))} KB`;
}

function toJpegFileName(originalName) {
  const clean = String(originalName || 'product-photo').replace(/\.[^.]+$/, '');
  return `${clean || 'product-photo'}.jpg`;
}

function isLikelyImage(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(String(file.name || ''));
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close?.()
      };
    } catch {
      // Fall through to HTMLImageElement loader for browsers without option/format support
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl)
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read this photo format. Please use a JPEG, PNG, or WEBP image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to optimize photo. Please try another image.'));
          return;
        }
        resolve(blob);
      },
      type,
      quality
    );
  });
}

function releaseCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

// Progressive step-halving avoids jagged/soft edges when downscaling large 12MP-48MP phone photos
function renderScaledCanvas(decoded, targetW, targetH) {
  const srcW = decoded.width;
  const srcH = decoded.height;
  const maxRatio = Math.max(srcW / targetW, srcH / targetH);

  let sourceCanvas = null;
  let curW = srcW;
  let curH = srcH;

  if (maxRatio > 1.8) {
    let stepW = Math.max(targetW, Math.round(curW * 0.5));
    let stepH = Math.max(targetH, Math.round(curH * 0.5));

    while (stepW > targetW * 1.45 || stepH > targetH * 1.45 || !sourceCanvas) {
      const nextCanvas = document.createElement('canvas');
      nextCanvas.width = stepW;
      nextCanvas.height = stepH;
      const nextCtx = nextCanvas.getContext('2d');
      if (!nextCtx) {
        releaseCanvas(nextCanvas);
        releaseCanvas(sourceCanvas);
        throw new Error('Image optimizer is unavailable on this browser.');
      }
      nextCtx.imageSmoothingEnabled = true;
      nextCtx.imageSmoothingQuality = 'high';

      if (!sourceCanvas) {
        nextCtx.fillStyle = '#FFFFFF';
        nextCtx.fillRect(0, 0, stepW, stepH);
        decoded.draw(nextCtx, stepW, stepH);
      } else {
        nextCtx.drawImage(sourceCanvas, 0, 0, curW, curH, 0, 0, stepW, stepH);
        releaseCanvas(sourceCanvas);
      }

      sourceCanvas = nextCanvas;
      curW = stepW;
      curH = stepH;

      if (curW <= targetW * 1.45 && curH <= targetH * 1.45) break;
      stepW = Math.max(targetW, Math.round(curW * 0.5));
      stepH = Math.max(targetH, Math.round(curH * 0.5));
    }
  }

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = targetW;
  finalCanvas.height = targetH;
  const ctx = finalCanvas.getContext('2d');
  if (!ctx) {
    releaseCanvas(sourceCanvas);
    releaseCanvas(finalCanvas);
    throw new Error('Image optimizer is unavailable on this browser.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);

  if (sourceCanvas) {
    ctx.drawImage(sourceCanvas, 0, 0, curW, curH, 0, 0, targetW, targetH);
    releaseCanvas(sourceCanvas);
  } else {
    decoded.draw(ctx, targetW, targetH);
  }

  return finalCanvas;
}

export async function prepareProductImage(file) {
  if (!isLikelyImage(file)) {
    throw new Error(`"${file?.name || 'File'}" is not a supported image. Please pick JPEG, PNG, or WEBP.`);
  }

  const mime = String(file.type || '').toLowerCase();
  if (DIRECT_ALLOWED_TYPES.has(mime) && file.size > 0 && file.size <= MAX_COMPRESSED_BYTES) {
    return file;
  }

  const decoded = await decodeImageSource(file);
  let activeCanvas = null;
  let activeMaxDim = null;
  let bestBlob = null;

  try {
    for (const step of COMPRESSION_STEPS) {
      const scale = Math.min(1, step.maxDimension / Math.max(decoded.width, decoded.height, 1));
      const targetW = Math.max(1, Math.round(decoded.width * scale));
      const targetH = Math.max(1, Math.round(decoded.height * scale));
      const dimKey = `${targetW}x${targetH}`;

      if (!activeCanvas || activeMaxDim !== dimKey) {
        releaseCanvas(activeCanvas);
        activeCanvas = renderScaledCanvas(decoded, targetW, targetH);
        activeMaxDim = dimKey;
      }

      const blob = await canvasToBlob(activeCanvas, 'image/jpeg', step.quality);
      bestBlob = blob;

      if (blob.size <= MAX_COMPRESSED_BYTES) {
        return new File([blob], toJpegFileName(file.name), {
          type: 'image/jpeg',
          lastModified: Date.now()
        });
      }
    }

    if (bestBlob && bestBlob.size <= MAX_COMPRESSED_BYTES) {
      return new File([bestBlob], toJpegFileName(file.name), {
        type: 'image/jpeg',
        lastModified: Date.now()
      });
    }

    throw new Error(
      `Could not compress "${file?.name || 'photo'}" under 2 MB. Please crop or pick a clearer photo.`
    );
  } finally {
    releaseCanvas(activeCanvas);
    decoded.cleanup();
  }
}
