import { Admin, User } from '../models/mysql/index.js';
import { verifyAdminAccessToken, verifyUserAccessToken } from '../services/tokenService.js';

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function verifyUserToken(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'User authentication required' });
    }

    const decoded = verifyUserAccessToken(token);
    if (decoded.role !== 'user') {
      return res.status(403).json({ success: false, message: 'Invalid user portal token' });
    }

    const user = await User.findByPk(decoded.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'User account not found or disabled' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired user token' });
  }
}

export function requireVerifiedUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (!req.user.isVerified) {
    return res.status(403).json({
      success: false,
      code: 'EMAIL_OTP_REQUIRED',
      message: 'Please complete Gmail OTP verification before placing orders.'
    });
  }
  if (!req.user.shopAddressEncrypted) {
    return res.status(403).json({
      success: false,
      code: 'ADDRESS_REQUIRED',
      message: 'Please provide your Address before placing orders.'
    });
  }
  next();
}

export async function verifyAdminToken(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'Admin authentication required' });
    }

    // Uses dedicated ADMIN_JWT_ACCESS_SECRET + audience, blocking all standard user tokens
    const decoded = verifyAdminAccessToken(token);
    if (decoded.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Admin privileges required' });
    }

    const admin = await Admin.findByPk(decoded.sub);
    if (!admin || !admin.isActive) {
      return res.status(401).json({ success: false, message: 'Admin account not found or inactive' });
    }

    req.admin = admin;
    next();
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        code: 'TOKEN_EXPIRED',
        message: 'Admin access token expired'
      });
    }
    return res.status(403).json({
      success: false,
      message: 'Forbidden: invalid, expired, or non-admin token'
    });
  }
}

export function requireSuperAdmin(req, res, next) {
  if (!req.admin || req.admin.role !== 'super_admin') {
    return res.status(403).json({
      success: false,
      message: 'Super Admin role required for this operation'
    });
  }
  next();
}
