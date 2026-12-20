import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { JWT_AUDIENCES } from '../config/constants.js';

const ISSUER = 'partbook-api';

export const USER_REFRESH_COOKIE = 'pb_user_rt';
export const ADMIN_REFRESH_COOKIE = 'pb_admin_rt';

export function signUserAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      role: 'user',
      isVerified: Boolean(user.isVerified)
    },
    env.jwt.userAccessSecret,
    {
      expiresIn: env.jwt.accessExpiresIn,
      audience: JWT_AUDIENCES.USER,
      issuer: ISSUER
    }
  );
}

export function signUserRefreshToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      role: 'user',
      tokenType: 'refresh'
    },
    env.jwt.userRefreshSecret,
    {
      expiresIn: env.jwt.refreshExpiresIn,
      audience: JWT_AUDIENCES.USER,
      issuer: ISSUER
    }
  );
}

export function verifyUserAccessToken(token) {
  return jwt.verify(token, env.jwt.userAccessSecret, {
    audience: JWT_AUDIENCES.USER,
    issuer: ISSUER
  });
}

export function verifyUserRefreshToken(token) {
  return jwt.verify(token, env.jwt.userRefreshSecret, {
    audience: JWT_AUDIENCES.USER,
    issuer: ISSUER
  });
}

export function signAdminAccessToken(admin) {
  return jwt.sign(
    {
      sub: String(admin.id),
      email: admin.email,
      role: 'admin',
      adminRole: admin.role
    },
    env.jwt.adminAccessSecret,
    {
      expiresIn: env.jwt.accessExpiresIn,
      audience: JWT_AUDIENCES.ADMIN,
      issuer: ISSUER
    }
  );
}

export function signAdminRefreshToken(admin) {
  return jwt.sign(
    {
      sub: String(admin.id),
      role: 'admin',
      tokenType: 'refresh'
    },
    env.jwt.adminRefreshSecret,
    {
      expiresIn: env.jwt.refreshExpiresIn,
      audience: JWT_AUDIENCES.ADMIN,
      issuer: ISSUER
    }
  );
}

export function verifyAdminAccessToken(token) {
  return jwt.verify(token, env.jwt.adminAccessSecret, {
    audience: JWT_AUDIENCES.ADMIN,
    issuer: ISSUER
  });
}

export function verifyAdminRefreshToken(token) {
  return jwt.verify(token, env.jwt.adminRefreshSecret, {
    audience: JWT_AUDIENCES.ADMIN,
    issuer: ISSUER
  });
}

export function getRefreshCookieOptions(cookiePath) {
  const isHttpsCookie = env.isProd || env.tls.enforceHttps;
  return {
    httpOnly: true,
    secure: isHttpsCookie,
    sameSite: isHttpsCookie ? 'none' : 'strict',
    path: cookiePath,
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
}

export function getClearCookieOptions(cookiePath) {
  const isHttpsCookie = env.isProd || env.tls.enforceHttps;
  return {
    httpOnly: true,
    secure: isHttpsCookie,
    sameSite: isHttpsCookie ? 'none' : 'strict',
    path: cookiePath
  };
}
