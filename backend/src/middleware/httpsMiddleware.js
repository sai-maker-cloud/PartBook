import { env } from '../config/env.js';

export function enforceHttpsMiddleware(req, res, next) {
  if (!env.tls.enforceHttps) {
    return next();
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (req.secure || forwardedProto === 'https') {
    return next();
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  }
  return res.status(403).json({
    success: false,
    message: 'TLS/HTTPS is required for all API requests.'
  });
}
