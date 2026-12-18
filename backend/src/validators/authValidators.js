import { z } from 'zod';

const mobileRegex = /^\+?[1-9]\d{7,14}$/;

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(255),
    password: z.string().min(8).max(128),
    mobileNumber: z
      .string()
      .trim()
      .transform((v) => v.replace(/[\s()-]/g, ''))
      .refine((v) => mobileRegex.test(v), 'Enter a valid mobile number with country code (e.g. +919876543210)'),
    address: z.string().trim().optional(),
    shopAddress: z.string().trim().optional()
  })
  .superRefine((data, ctx) => {
    const resolved = (data.address ?? data.shopAddress ?? '').trim();
    if (resolved.length < 8 || resolved.length > 600) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['address'],
        message: 'Address must be between 8 and 600 characters'
      });
    }
  });

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

export const googleAuthSchema = z.object({
  idToken: z.string().min(10)
});

export const verifyOtpSchema = z.object({
  userId: z.coerce.number().int().positive().optional(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit number'),
  purpose: z
    .enum(['registration', 'google_onboarding', 'mobile_update', 'login_2fa'])
    .optional()
    .default('registration')
});

export const sendOtpSchema = z.object({
  mobileNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s()-]/g, ''))
    .refine((v) => mobileRegex.test(v), 'Enter a valid mobile number')
    .optional(),
  purpose: z
    .enum(['registration', 'google_onboarding', 'mobile_update', 'login_2fa'])
    .optional()
    .default('registration')
});

export const completeOnboardingSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    mobileNumber: z
      .string()
      .trim()
      .transform((v) => v.replace(/[\s()-]/g, ''))
      .refine((v) => mobileRegex.test(v), 'Enter a valid mobile number'),
    address: z.string().trim().optional(),
    shopAddress: z.string().trim().optional()
  })
  .superRefine((data, ctx) => {
    const resolved = (data.address ?? data.shopAddress ?? '').trim();
    if (resolved.length < 8 || resolved.length > 600) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['address'],
        message: 'Address must be between 8 and 600 characters'
      });
    }
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  address: z.string().trim().min(8).max(600).optional(),
  shopAddress: z.string().trim().min(8).max(600).optional()
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255)
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit number'),
  newPassword: z.string().min(8).max(128)
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128)
});

export const userAddressSchema = z.object({
  label: z.string().trim().min(2).max(80),
  recipientName: z.string().trim().max(200).optional().default(''),
  shopName: z.string().trim().max(200).optional().default(''),
  address: z.string().trim().min(8).max(600),
  isDefault: z.boolean().optional().default(false)
});

export const userVehicleSchema = z.object({
  nickname: z.string().trim().max(100).optional().default(''),
  make: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  year: z.coerce.number().int().min(1950).max(2035),
  engine: z.string().trim().max(100).optional().default('')
});
