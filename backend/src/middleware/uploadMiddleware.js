import multer from 'multer';

const storage = multer.memoryStorage();

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export const uploadImagesMiddleware = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 6
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, and WEBP image files are allowed'));
      return;
    }
    cb(null, true);
  }
});
