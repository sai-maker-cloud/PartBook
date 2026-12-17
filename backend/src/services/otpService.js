import crypto from 'crypto';
import twilio from 'twilio';
import { env } from '../config/env.js';
import { OTP_CONFIG } from '../config/constants.js';
import { OtpVerification, User } from '../models/mysql/index.js';
import {
  constantTimeEqualHex,
  decryptPII,
  hashOtp,
  hmacBlindIndex,
  maskMobile,
  normalizeMobile
} from './cryptoService.js';

export function generateNumericOtp(length = OTP_CONFIG.LENGTH) {
  const min = 10 ** (length - 1);
  const max = 10 ** length - 1;
  return String(crypto.randomInt(min, max + 1));
}

async function dispatchSms(mobileNumber, message) {
  const provider = env.sms.provider;

  if (provider === 'twilio' && env.sms.twilioAccountSid && env.sms.twilioAuthToken) {
    const client = twilio(env.sms.twilioAccountSid, env.sms.twilioAuthToken);
    await client.messages.create({
      body: message,
      from: env.sms.twilioFromNumber,
      to: mobileNumber
    });
    return { provider: 'twilio', delivered: true };
  }

  if (provider === 'msg91' && env.sms.msg91AuthKey && env.sms.msg91TemplateId) {
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        authkey: env.sms.msg91AuthKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        template_id: env.sms.msg91TemplateId,
        recipients: [{ mobiles: mobileNumber.replace('+', ''), var1: message }]
      })
    });
    if (!res.ok) {
      throw new Error(`MSG91 SMS error: ${res.status}`);
    }
    return { provider: 'msg91', delivered: true };
  }

  if (provider === 'fast2sms' && env.sms.fast2smsApiKey) {
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: env.sms.fast2smsApiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        route: 'q',
        message,
        numbers: mobileNumber.replace(/^\+91/, '')
      })
    });
    if (!res.ok) {
      throw new Error(`Fast2SMS error: ${res.status}`);
    }
    return { provider: 'fast2sms', delivered: true };
  }

  // Safe development/test gateway fallback
  console.info(`[Partbook SMS Sandbox] To ${maskMobile(mobileNumber)} -> ${message}`);
  return { provider: 'console', delivered: true };
}

export async function issueMobileOtp({
  userId,
  mobileNumber = null,
  purpose = 'registration',
  skipSms = false
}) {
  const normalized = mobileNumber ? normalizeMobile(mobileNumber) : '';
  const mobileHash = normalized ? hmacBlindIndex(normalized) : hmacBlindIndex(`user:${userId}`);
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

  let provider = 'email';
  if (!skipSms && normalized) {
    const message = `Your Partbook verification OTP is ${otp}. Valid for ${OTP_CONFIG.EXPIRY_MINUTES} minutes. Do not share it with anyone.`;
    const smsResult = await dispatchSms(normalized, message);
    provider = smsResult.provider;
  }

  return {
    otpId: record.id,
    expiresAt,
    maskedMobile: normalized ? maskMobile(normalized) : null,
    provider,
    ...(env.nodeEnv !== 'production' ? { devOtpPreview: otp } : {})
  };
}

export async function issuePasswordResetOtp({ user, sendEmailFn }) {
  const mobileNumber = user.mobileEncrypted ? decryptPII(user.mobileEncrypted) : null;
  const normalized = mobileNumber ? normalizeMobile(mobileNumber) : '';
  const mobileHash = normalized ? hmacBlindIndex(normalized) : hmacBlindIndex(`user:${user.id}`);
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
    mobileHash,
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts: OTP_CONFIG.MAX_ATTEMPTS
  });

  if (sendEmailFn) {
    await sendEmailFn({ userEmail: user.email, userName: user.fullName, otp });
  }
  if (normalized) {
    await dispatchSms(normalized, `Your Partbook password reset code is ${otp}. Valid for ${OTP_CONFIG.EXPIRY_MINUTES} minutes.`);
  }

  return {
    ...(env.nodeEnv !== 'production' ? { devOtpPreview: otp } : {})
  };
}

export async function verifyMobileOtp({ userId, otp, purpose = 'registration' }) {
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

  return { ok: true, status: 200, message: 'Verification completed successfully.' };
}
