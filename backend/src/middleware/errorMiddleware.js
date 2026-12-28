import multer from 'multer';

function mapKnownError(err) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return {
        status: 413,
        message: 'Image is too large. Please keep each photo under 10 MB.',
        expose: true
      };
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return {
        status: 400,
        message: 'Too many images uploaded. Maximum is 6 photos per part.',
        expose: true
      };
    }
    if (err.code === 'LIMIT_FIELD_VALUE') {
      return {
        status: 413,
        message: 'Camera photo payload is too large. Please retake or upload a smaller image.',
        expose: true
      };
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return {
        status: 400,
        message: 'Unexpected upload field. Please attach images using the product photo picker.',
        expose: true
      };
    }
    return {
      status: 400,
      message: err.message || 'Image upload failed.',
      expose: true
    };
  }

  if (err?.type === 'entity.too.large') {
    return {
      status: 413,
      message: 'Request payload is too large. Please upload fewer or smaller images.',
      expose: true
    };
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return {
      status: 400,
      message: 'Invalid JSON request payload.',
      expose: true
    };
  }

  if (err?.name === 'ValidationError' && err.errors) {
    const details = Object.values(err.errors)
      .map((item) => item?.message)
      .filter(Boolean)
      .join('; ');
    return {
      status: 400,
      message: details || 'Invalid data provided.',
      expose: true
    };
  }

  if (err?.name === 'CastError') {
    return {
      status: 400,
      message: `Invalid value for ${err.path || 'field'}.`,
      expose: true
    };
  }

  if (err?.code === 11000) {
    const keyName = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'record';
    const friendly =
      keyName === 'partNumber' || keyName === 'sku'
        ? 'part number'
        : keyName === 'slug'
          ? 'part name / part number'
          : keyName;
    return {
      status: 409,
      message: `A product with this ${friendly} already exists.`,
      expose: true
    };
  }

  return null;
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`
  });
}

export function errorHandler(err, req, res, _next) {
  const mapped = mapKnownError(err);
  const status = mapped?.status || err.statusCode || err.status || 500;
  const expose = mapped?.expose ?? Boolean(err.expose);
  const rawMessage = mapped?.message || err.message || 'Internal server error';
  const message =
    status >= 500 && process.env.NODE_ENV === 'production' && !expose
      ? 'Internal server error'
      : rawMessage;

  if (status >= 500) {
    console.error('[Partbook Error]', {
      method: req?.method,
      url: req?.originalUrl,
      name: err?.name,
      code: err?.code,
      httpCode: err?.http_code,
      message: err?.message,
      stack: err?.stack
    });
  }

  res.status(status).json({
    success: false,
    message
  });
}
