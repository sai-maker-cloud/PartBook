import { Router } from 'express';
import {
  addMyAddress,
  addMyVehicle,
  changePassword,
  completeGoogleOnboarding,
  deleteMyAddress,
  deleteMyVehicle,
  forgotPassword,
  getUserProfile,
  googleAuthUser,
  listMyAddresses,
  listMyVehicles,
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
  resendUserOtp,
  resetPassword,
  updateUserProfile,
  verifyUserOtp
} from '../controllers/userAuthController.js';
import { verifyUserToken } from '../middleware/authMiddleware.js';
import { verifyCsrfProtection } from '../middleware/csrfMiddleware.js';
import { authRateLimiter, otpRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import {
  changePasswordSchema,
  completeOnboardingSchema,
  forgotPasswordSchema,
  googleAuthSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sendOtpSchema,
  updateProfileSchema,
  userAddressSchema,
  userVehicleSchema,
  verifyOtpSchema
} from '../validators/authValidators.js';

const router = Router();

router.post('/register', authRateLimiter, validateBody(registerSchema), registerUser);
router.post('/login', authRateLimiter, validateBody(loginSchema), loginUser);
router.post('/google', authRateLimiter, validateBody(googleAuthSchema), googleAuthUser);
router.post('/forgot-password', otpRateLimiter, validateBody(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', otpRateLimiter, validateBody(resetPasswordSchema), resetPassword);

router.post('/verify-otp', otpRateLimiter, verifyUserToken, validateBody(verifyOtpSchema), verifyUserOtp);
router.post('/resend-otp', otpRateLimiter, verifyUserToken, validateBody(sendOtpSchema), resendUserOtp);
router.post(
  '/google-onboarding',
  verifyUserToken,
  validateBody(completeOnboardingSchema),
  completeGoogleOnboarding
);

router.post('/refresh', verifyCsrfProtection, refreshUserSession);
router.post('/logout', verifyCsrfProtection, logoutUser);

router.get('/me', verifyUserToken, getUserProfile);
router.put('/me', verifyUserToken, validateBody(updateProfileSchema), updateUserProfile);
router.post('/change-password', verifyUserToken, validateBody(changePasswordSchema), changePassword);

router.get('/addresses', verifyUserToken, listMyAddresses);
router.post('/addresses', verifyUserToken, validateBody(userAddressSchema), addMyAddress);
router.delete('/addresses/:id', verifyUserToken, deleteMyAddress);

router.get('/vehicles', verifyUserToken, listMyVehicles);
router.post('/vehicles', verifyUserToken, validateBody(userVehicleSchema), addMyVehicle);
router.delete('/vehicles/:id', verifyUserToken, deleteMyVehicle);

export default router;
