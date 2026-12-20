import bcrypt from 'bcryptjs';
import { Admin } from '../models/mysql/index.js';
import { hashToken } from '../services/cryptoService.js';
import {
  ADMIN_REFRESH_COOKIE,
  getClearCookieOptions,
  getRefreshCookieOptions,
  signAdminAccessToken,
  signAdminRefreshToken,
  verifyAdminRefreshToken
} from '../services/tokenService.js';

function sanitizeAdmin(admin) {
  return {
    id: Number(admin.id),
    fullName: admin.fullName,
    email: admin.email,
    role: admin.role,
    lastLoginAt: admin.lastLoginAt
  };
}

async function issueAdminSession(admin, res) {
  const accessToken = signAdminAccessToken(admin);
  const refreshToken = signAdminRefreshToken(admin);
  await admin.update({
    refreshTokenHash: hashToken(refreshToken),
    lastLoginAt: new Date()
  });
  res.cookie(ADMIN_REFRESH_COOKIE, refreshToken, getRefreshCookieOptions('/api/admin/auth'));
  return accessToken;
}

export async function loginAdmin(req, res, next) {
  try {
    const { email, password } = req.body;
    const admin = await Admin.findOne({ where: { email: email.toLowerCase() } });
    if (!admin || !admin.isActive) {
      return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
    }

    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
    }

    const accessToken = await issueAdminSession(admin, res);
    return res.json({
      success: true,
      accessToken,
      admin: sanitizeAdmin(admin)
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshAdminSession(req, res) {
  try {
    const token = req.cookies?.[ADMIN_REFRESH_COOKIE];
    if (!token) {
      return res.status(401).json({ success: false, message: 'Admin refresh cookie missing' });
    }

    const decoded = verifyAdminRefreshToken(token);
    if (decoded.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Invalid admin token scope' });
    }

    const admin = await Admin.findByPk(decoded.sub);
    if (!admin || !admin.isActive || admin.refreshTokenHash !== hashToken(token)) {
      return res.status(401).json({ success: false, message: 'Admin session expired or revoked' });
    }

    const accessToken = await issueAdminSession(admin, res);
    return res.json({
      success: true,
      accessToken,
      admin: sanitizeAdmin(admin)
    });
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid admin refresh session' });
  }
}

export async function logoutAdmin(req, res, next) {
  try {
    const token = req.cookies?.[ADMIN_REFRESH_COOKIE];
    if (token) {
      try {
        const decoded = verifyAdminRefreshToken(token);
        await Admin.update({ refreshTokenHash: null }, { where: { id: decoded.sub } });
      } catch {
        // Ignore expired cookie
      }
    }
    res.clearCookie(ADMIN_REFRESH_COOKIE, getClearCookieOptions('/api/admin/auth'));
    return res.json({ success: true, message: 'Admin logged out' });
  } catch (err) {
    next(err);
  }
}

export async function getAdminProfile(req, res) {
  return res.json({
    success: true,
    admin: sanitizeAdmin(req.admin)
  });
}
