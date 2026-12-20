import crypto from 'crypto';
import { env } from '../config/env.js';

export const CSRF_COOKIE_NAME = 'pb_csrf_token';

export function issueCsrfToken(req, res) {
  const token = crypto.randomBytes(24).toString('hex');
  const isHttpsCookie = env.isProd || env.tls.enforceHttps;
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: isHttpsCookie,
    sameSite: isHttpsCookie ? 'none' : 'strict',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000
  });
  res.setHeader('X-CSRF-Token', token);
  return res.json({ success: true, csrfToken: token });
}

export function verifyCsrfProtection(req, res, next) {
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return res.status(403).json({
      success: false,
      message: 'CSRF validation failed: missing token'
    });
  }

  const bufA = Buffer.from(String(cookieToken));
  const bufB = Buffer.from(String(headerToken));
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return res.status(403).json({
      success: false,
      message: 'CSRF validation failed: token mismatch'
    });
  }

  next();
}
