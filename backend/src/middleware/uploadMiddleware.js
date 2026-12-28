import multer from 'multer';

const storage = multer.memoryStorage();

export const MAX_IMAGE_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per photo
export const MAX_IMAGE_FILES = 6;
export const MAX_MULTIPART_FIELD_SIZE_BYTES = 12 * 1024 * 1024; // Accommodates base64 cameraImages arrays

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export const uploadImagesMiddleware = multer({
  storage,
  limits: {
    fileSize: MAX_IMAGE_FILE_SIZE_BYTES,
    files: MAX_IMAGE_FILES,
    fieldSize: MAX_MULTIPART_FIELD_SIZE_BYTES
  },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    if (!ALLOWED_MIMES.has(mime)) {
      const err = new Error(
        `Unsupported image format (${file.mimetype || 'unknown'}). Please upload a JPEG, PNG, or WEBP photo.`
      );
      err.statusCode = 400;
      err.expose = true;
      cb(err);
      return;
    }
    cb(null, true);
  }
});
