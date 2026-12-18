import crypto from 'crypto';
import { env } from '../config/env.js';
import { OTP_CONFIG } from '../config/constants.js';
import { OtpVerification, User } from '../models/mysql/index.js';
import {
  constantTimeEqualHex,
  hashOtp,
  hmacBlindIndex,
  normalizeMobile
} from './cryptoService.js';
import { sendVerificationOtpEmail } from './emailService.js';

export function generateNumericOtp(length = OTP_CONFIG.LENGTH) {
  const min = 10 ** (length - 1);
  const max = 10 ** length - 1;
  return String(crypto.randomInt(min, max + 1));
}

export function maskEmail(email) {
  const raw = String(email || '').trim();
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx);
  if (local.length <= 2) return `${local[0]}***${domain}`;
  return `${local.slice(0, 2)}***${domain}`;
}

export async function issueEmailOtp({
  userId,
  userEmail,
  userName = 'Customer',
  mobileNumber = null,
  purpose = 'registration'
}) {
  if (!userEmail) {
    throw new Error('User email address is required to send verification OTP');
  }

  const normalized = mobileNumber ? normalizeMobile(mobileNumber) : '';
  const mobileHash = normalized ? hmacBlindIndex(normalized) : hmacBlindIndex(`email:${userId}`);
  const otp = generateNumericOtp(OTP_CONFIG.LENGTH);
  const otpHash = hashOtp(otp, userId, purpose);
  const expiresAt = new Date(Date.now() + OTP_CONFIG.EXPIRY_MINUTES * 60 * 1000);

  // Invalidate prior unverified OTPs for same user & purpose
  await OtpVerification.update(
    { expiresAt: new Date(Date.now() - 1000) },
    {
      where: {
        userId,
        purpose,
        verifiedAt: null
      }
    }
  );

  const record = await OtpVerification.create({
    userId,
    purpose,
    mobileHash,
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts: OTP_CONFIG.MAX_ATTEMPTS
  });

  let deliveryMode = 'sandbox';
  let emailSent = false;
  let emailError = null;

  try {
    const info = await sendVerificationOtpEmail({ userEmail, userName, otp, purpose });
    deliveryMode = info?.deliveryMode || 'sandbox';
    emailSent = deliveryMode === 'smtp';
  } catch (err) {
    if (env.nodeEnv === 'production') {
      throw err;
    }
    emailError = err.message;
    deliveryMode = 'dev_fallback';
    console.warn(`[Partbook Email OTP Warning] Could not send via Gmail (${err.message}). Dev preview OTP: ${otp}`);
  }

  return {
    otpId: record.id,
    expiresAt,
    maskedEmail: maskEmail(userEmail),
    provider: deliveryMode === 'smtp' ? 'gmail' : deliveryMode,
    emailSent,
    deliveryMode,
    ...(emailError ? { emailError } : {}),
    ...(env.nodeEnv !== 'production' ? { devOtpPreview: otp } : {})
  };
}

export async function issuePasswordResetOtp({ user, sendEmailFn }) {
  const otp = generateNumericOtp(OTP_CONFIG.LENGTH);
  const otpHash = hashOtp(otp, user.id, 'password_reset');
  const expiresAt = new Date(Date.now() + OTP_CONFIG.EXPIRY_MINUTES * 60 * 1000);

  await OtpVerification.update(
    { expiresAt: new Date(Date.now() - 1000) },
    { where: { userId: user.id, purpose: 'password_reset', verifiedAt: null } }
  );

  await OtpVerification.create({
    userId: user.id,
    purpose: 'password_reset',
    mobileHash: hmacBlindIndex(`email:${user.id}`),
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts: OTP_CONFIG.MAX_ATTEMPTS
  });

  if (sendEmailFn) {
    try {
      await sendEmailFn({ userEmail: user.email, userName: user.fullName, otp });
    } catch (err) {
      if (env.nodeEnv === 'production') {
        throw err;
      }
      console.warn(`[Partbook Password Reset Warning] Could not send via Gmail (${err.message}). Dev OTP: ${otp}`);
    }
  }

  return {
    ...(env.nodeEnv !== 'production' ? { devOtpPreview: otp } : {})
  };
}

export async function verifyEmailOtp({ userId, otp, purpose = 'registration' }) {
  const latest = await OtpVerification.findOne({
    where: {
      userId,
      purpose,
      verifiedAt: null
    },
    order: [['createdAt', 'DESC']]
  });

  if (!latest) {
    return { ok: false, status: 400, message: 'No active OTP found. Please request a new code.' };
  }

  if (new Date(latest.expiresAt).getTime() < Date.now()) {
    return { ok: false, status: 400, message: 'OTP has expired. Please request a new code.' };
  }

  if (latest.attempts >= latest.maxAttempts) {
    return {
      ok: false,
      status: 429,
      message: 'Maximum OTP verification attempts (3) exceeded. Please request a new OTP.'
    };
  }

  const expectedHash = hashOtp(otp, userId, purpose);
  const isMatch = constantTimeEqualHex(expectedHash, latest.otpHash);

  if (!isMatch) {
    const nextAttempts = latest.attempts + 1;
    await latest.update({ attempts: nextAttempts });
    const remaining = Math.max(0, latest.maxAttempts - nextAttempts);
    return {
      ok: false,
      status: 400,
      message:
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt(s) remaining.`
          : 'Invalid OTP. Maximum attempts reached; please request a new code.'
    };
  }

  await latest.update({ verifiedAt: new Date() });
  if (purpose !== 'password_reset') {
    await User.update({ isVerified: true }, { where: { id: userId } });
  }

  return { ok: true, status: 200, message: 'Email verification completed successfully.' };
}
