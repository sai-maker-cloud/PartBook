const DIRECT_ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const FAST_PATH_MAX_BYTES = 900 * 1024;
const MAX_DIMENSION = 1600;
const TARGET_QUALITY = 0.84;
const FALLBACK_QUALITY = 0.72;
const HARD_MAX_OUTPUT_BYTES = 2.5 * 1024 * 1024;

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

export async function prepareProductImage(file) {
  if (!isLikelyImage(file)) {
    throw new Error(`"${file?.name || 'File'}" is not a supported image. Please pick JPEG, PNG, or WEBP.`);
  }

  const mime = String(file.type || '').toLowerCase();
  if (DIRECT_ALLOWED_TYPES.has(mime) && file.size > 0 && file.size <= FAST_PATH_MAX_BYTES) {
    return file;
  }

  const decoded = await decodeImageSource(file);
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(decoded.width, decoded.height, 1));
    const targetW = Math.max(1, Math.round(decoded.width * scale));
    const targetH = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image optimizer is unavailable on this browser.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    decoded.draw(ctx, targetW, targetH);

    let blob = await canvasToBlob(canvas, 'image/jpeg', TARGET_QUALITY);
    if (blob.size > HARD_MAX_OUTPUT_BYTES) {
      blob = await canvasToBlob(canvas, 'image/jpeg', FALLBACK_QUALITY);
    }

    return new File([blob], toJpegFileName(file.name), {
      type: 'image/jpeg',
      lastModified: Date.now()
    });
  } finally {
    decoded.cleanup();
  }
}
