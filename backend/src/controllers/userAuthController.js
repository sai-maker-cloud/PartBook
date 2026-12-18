import bcrypt from 'bcryptjs';
import { BCRYPT_SALT_ROUNDS } from '../config/constants.js';
import { User, UserAddress, UserVehicle } from '../models/mysql/index.js';
import {
  decryptPII,
  encryptPII,
  hashToken,
  hmacBlindIndex,
  maskMobile,
  normalizeMobile
} from '../services/cryptoService.js';
import { sendPasswordResetOtpEmail } from '../services/emailService.js';
import { verifyGoogleIdToken } from '../services/googleAuthService.js';
import {
  issueEmailOtp,
  issuePasswordResetOtp,
  verifyEmailOtp
} from '../services/otpService.js';
import {
  USER_REFRESH_COOKIE,
  getRefreshCookieOptions,
  signUserAccessToken,
  signUserRefreshToken,
  verifyUserRefreshToken
} from '../services/tokenService.js';

function sanitizeUserResponse(user) {
  const mobile = user.mobileEncrypted ? decryptPII(user.mobileEncrypted) : null;
  const address = user.shopAddressEncrypted ? decryptPII(user.shopAddressEncrypted) : null;
  return {
    id: Number(user.id),
    fullName: user.fullName,
    email: user.email,
    authProvider: user.authProvider,
    mobileNumber: mobile,
    maskedMobile: mobile ? maskMobile(mobile) : null,
    address: address || '',
    isVerified: Boolean(user.isVerified),
    needsOnboarding: !user.isVerified || !address || !mobile,
    createdAt: user.createdAt
  };
}

async function issueUserSession(user, res) {
  const accessToken = signUserAccessToken(user);
  const refreshToken = signUserRefreshToken(user);
  await user.update({ refreshTokenHash: hashToken(refreshToken) });
  res.cookie(USER_REFRESH_COOKIE, refreshToken, getRefreshCookieOptions('/api/auth'));
  return accessToken;
}

export async function registerUser(req, res, next) {
  try {
    const { fullName, email, password, mobileNumber, address, shopAddress } = req.body;
    const resolvedAddress = (address || shopAddress || '').trim();
    const normalizedEmail = email.toLowerCase();
    const normalizedMobile = normalizeMobile(mobileNumber);
    const mobileHash = hmacBlindIndex(normalizedMobile);

    const existingEmail = await User.findOne({ where: { email: normalizedEmail } });
    if (existingEmail) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists' });
    }

    const existingMobile = await User.findOne({ where: { mobileHash } });
    if (existingMobile) {
      return res.status(409).json({ success: false, message: 'This mobile number is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    const user = await User.create({
      fullName,
      email: normalizedEmail,
      passwordHash,
      authProvider: 'local',
      mobileEncrypted: encryptPII(normalizedMobile),
      mobileHash,
      shopName: null,
      shopAddressEncrypted: encryptPII(resolvedAddress),
      gstin: null,
      isVerified: false,
      isActive: true
    });

    let otpMeta;
    try {
      otpMeta = await issueEmailOtp({
        userId: user.id,
        userEmail: user.email,
        userName: user.fullName,
        mobileNumber: normalizedMobile,
        purpose: 'registration'
      });
    } catch (otpErr) {
      await user.destroy().catch(() => {});
      return res.status(502).json({
        success: false,
        message: otpErr.message || 'Failed to send verification OTP via Gmail'
      });
    }

    const accessToken = await issueUserSession(user, res);

    return res.status(201).json({
      success: true,
      message: `Account created. Verify the 6-digit OTP sent to ${otpMeta.maskedEmail || 'your Gmail'}.`,
      accessToken,
      user: sanitizeUserResponse(user),
      otp: otpMeta
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyUserOtp(req, res, next) {
  try {
    const targetUserId = req.user.id;

    const result = await verifyEmailOtp({
      userId: targetUserId,
      otp: req.body.otp,
      purpose: req.body.purpose
    });

    if (!result.ok) {
      return res.status(result.status).json({ success: false, message: result.message });
    }

    const user = await User.findByPk(targetUserId);
    const accessToken = await issueUserSession(user, res);

    return res.json({
      success: true,
      message: result.message,
      accessToken,
      user: sanitizeUserResponse(user)
    });
  } catch (err) {
    next(err);
  }
}

export async function resendUserOtp(req, res, next) {
  try {
    const user = req.user;
    let mobileNumber = req.body.mobileNumber ? normalizeMobile(req.body.mobileNumber) : null;

    if (mobileNumber) {
      const mobileHash = hmacBlindIndex(mobileNumber);
      const conflict = await User.findOne({ where: { mobileHash } });
      if (conflict && Number(conflict.id) !== Number(user.id)) {
        return res.status(409).json({ success: false, message: 'Mobile number is already linked to another account' });
      }
      await user.update({
        mobileEncrypted: encryptPII(mobileNumber),
        mobileHash,
        isVerified: false
      });
    } else if (user.mobileEncrypted) {
      mobileNumber = decryptPII(user.mobileEncrypted);
    }

    const otpMeta = await issueEmailOtp({
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      mobileNumber,
      purpose: req.body.purpose || 'registration'
    });

    return res.json({
      success: true,
      message: `Verification OTP sent to ${otpMeta.maskedEmail}`,
      otp: otpMeta
    });
  } catch (err) {
    next(err);
  }
}

export async function loginUser(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ where: { email: email.toLowerCase() } });

    if (!user || !user.passwordHash) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const accessToken = await issueUserSession(user, res);

    return res.json({
      success: true,
      accessToken,
      user: sanitizeUserResponse(user)
    });
  } catch (err) {
    next(err);
  }
}

export async function googleAuthUser(req, res, next) {
  try {
    const profile = await verifyGoogleIdToken(req.body.idToken);

    let user = await User.findOne({ where: { googleId: profile.googleId } });
    if (!user) {
      user = await User.findOne({ where: { email: profile.email } });
      if (user) {
        await user.update({
          googleId: profile.googleId,
          authProvider: 'google'
        });
      } else {
        user = await User.create({
          fullName: profile.fullName,
          email: profile.email,
          googleId: profile.googleId,
          authProvider: 'google',
          isVerified: false,
          isActive: true
        });
      }
    }

    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account disabled' });
    }

    const accessToken = await issueUserSession(user, res);
    return res.json({
      success: true,
      accessToken,
      user: sanitizeUserResponse(user)
    });
  } catch (err) {
    next(err);
  }
}

export async function completeGoogleOnboarding(req, res, next) {
  try {
    const user = req.user;
    const { fullName, mobileNumber, address, shopAddress } = req.body;
    const resolvedAddress = (address || shopAddress || '').trim();
    const normalizedMobile = normalizeMobile(mobileNumber);
    const mobileHash = hmacBlindIndex(normalizedMobile);

    const existingMobile = await User.findOne({ where: { mobileHash } });
    if (existingMobile && Number(existingMobile.id) !== Number(user.id)) {
      return res.status(409).json({ success: false, message: 'This mobile number is already registered' });
    }

    await user.update({
      ...(fullName ? { fullName } : {}),
      mobileEncrypted: encryptPII(normalizedMobile),
      mobileHash,
      shopName: null,
      shopAddressEncrypted: encryptPII(resolvedAddress),
      gstin: null,
      isVerified: false
    });

    const otpMeta = await issueEmailOtp({
      userId: user.id,
      userEmail: user.email,
      userName: fullName || user.fullName,
      mobileNumber: normalizedMobile,
      purpose: 'google_onboarding'
    });

    return res.json({
      success: true,
      message: `Address saved. Verify the 6-digit OTP sent to ${otpMeta.maskedEmail || 'your Gmail'} to activate checkout.`,
      user: sanitizeUserResponse(user),
      otp: otpMeta
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshUserSession(req, res, next) {
  try {
    const token = req.cookies?.[USER_REFRESH_COOKIE];
    if (!token) {
      return res.status(401).json({ success: false, message: 'Refresh cookie missing' });
    }

    const decoded = verifyUserRefreshToken(token);
    if (decoded.role !== 'user') {
      return res.status(403).json({ success: false, message: 'Invalid refresh token scope' });
    }

    const user = await User.findByPk(decoded.sub);
    if (!user || !user.isActive || user.refreshTokenHash !== hashToken(token)) {
      return res.status(401).json({ success: false, message: 'Refresh session revoked or invalid' });
    }

    const accessToken = await issueUserSession(user, res);
    return res.json({
      success: true,
      accessToken,
      user: sanitizeUserResponse(user)
    });
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired refresh session' });
  }
}

export async function logoutUser(req, res, next) {
  try {
    const token = req.cookies?.[USER_REFRESH_COOKIE];
    if (token) {
      try {
        const decoded = verifyUserRefreshToken(token);
        await User.update({ refreshTokenHash: null }, { where: { id: decoded.sub } });
      } catch {
        // Ignore expired cookie on logout
      }
    }
    res.clearCookie(USER_REFRESH_COOKIE, { path: '/api/auth' });
    return res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
}

export async function getUserProfile(req, res) {
  return res.json({
    success: true,
    user: sanitizeUserResponse(req.user)
  });
}

export async function updateUserProfile(req, res, next) {
  try {
    const { fullName, address, shopAddress } = req.body;
    const resolvedAddress = (address || shopAddress || '').trim();
    const updates = {};
    if (fullName) updates.fullName = fullName;
    if (resolvedAddress) updates.shopAddressEncrypted = encryptPII(resolvedAddress);

    await req.user.update(updates);
    return res.json({
      success: true,
      message: 'Profile updated',
      user: sanitizeUserResponse(req.user)
    });
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const email = req.body.email.toLowerCase();
    const user = await User.findOne({ where: { email } });

    let devOtpPreview = null;
    if (user && user.isActive) {
      const issued = await issuePasswordResetOtp({
        user,
        sendEmailFn: sendPasswordResetOtpEmail
      });
      devOtpPreview = issued.devOtpPreview || null;
    }

    return res.json({
      success: true,
      message: 'If an account matches that email, a 6-digit password reset code has been sent.',
      ...(devOtpPreview ? { devOtpPreview } : {})
    });
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const { email, otp, newPassword } = req.body;
    const user = await User.findOne({ where: { email: email.toLowerCase() } });
    if (!user || !user.isActive) {
      return res.status(400).json({ success: false, message: 'Invalid email or reset code' });
    }

    const result = await verifyEmailOtp({
      userId: user.id,
      otp,
      purpose: 'password_reset'
    });
    if (!result.ok) {
      return res.status(result.status).json({ success: false, message: result.message });
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    await user.update({ passwordHash, refreshTokenHash: null });

    return res.json({
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.'
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!req.user.passwordHash) {
      const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
      await req.user.update({ passwordHash });
      return res.json({ success: true, message: 'Local password set for your account.' });
    }

    const valid = await bcrypt.compare(currentPassword, req.user.passwordHash);
    if (!valid) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect' });
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    await req.user.update({ passwordHash });
    return res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function listMyAddresses(req, res, next) {
  try {
    const rows = await UserAddress.findAll({
      where: { userId: req.user.id },
      order: [['isDefault', 'DESC'], ['createdAt', 'DESC']]
    });
    return res.json({
      success: true,
      addresses: rows.map((r) => ({
        id: Number(r.id),
        label: r.label,
        recipientName: r.shopName || '',
        address: decryptPII(r.addressEncrypted),
        isDefault: Boolean(r.isDefault)
      }))
    });
  } catch (err) {
    next(err);
  }
}

export async function addMyAddress(req, res, next) {
  try {
    const { label, recipientName, shopName, address, isDefault } = req.body;
    const contactName = (recipientName || shopName || '').trim();
    if (isDefault) {
      await UserAddress.update({ isDefault: false }, { where: { userId: req.user.id } });
      await req.user.update({
        shopAddressEncrypted: encryptPII(address)
      });
    }
    const created = await UserAddress.create({
      userId: req.user.id,
      label,
      shopName: contactName || null,
      addressEncrypted: encryptPII(address),
      isDefault
    });
    return res.status(201).json({
      success: true,
      address: {
        id: Number(created.id),
        label: created.label,
        recipientName: created.shopName || '',
        address,
        isDefault: Boolean(created.isDefault)
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteMyAddress(req, res, next) {
  try {
    await UserAddress.destroy({ where: { id: req.params.id, userId: req.user.id } });
    return res.json({ success: true, message: 'Address removed' });
  } catch (err) {
    next(err);
  }
}

export async function listMyVehicles(req, res, next) {
  try {
    const vehicles = await UserVehicle.findAll({
      where: { userId: req.user.id },
      order: [['createdAt', 'DESC']]
    });
    return res.json({ success: true, vehicles });
  } catch (err) {
    next(err);
  }
}

export async function addMyVehicle(req, res, next) {
  try {
    const vehicle = await UserVehicle.create({
      userId: req.user.id,
      ...req.body
    });
    return res.status(201).json({ success: true, vehicle });
  } catch (err) {
    next(err);
  }
}

export async function deleteMyVehicle(req, res, next) {
  try {
    await UserVehicle.destroy({ where: { id: req.params.id, userId: req.user.id } });
    return res.json({ success: true, message: 'Vehicle removed from garage' });
  } catch (err) {
    next(err);
  }
}
