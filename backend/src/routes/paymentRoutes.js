import { Router } from 'express';
import {
  confirmCodOrder,
  handleRazorpayWebhook,
  handleStripeWebhook,
  initiateCheckout,
  verifyRazorpayPayment,
  verifySandboxPayment,
  verifyStripePayment
} from '../controllers/paymentController.js';
import { requireVerifiedUser, verifyUserToken } from '../middleware/authMiddleware.js';
import { paymentRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import {
  confirmCodOrderSchema,
  initiatePaymentOrderSchema,
  verifyRazorpayPaymentSchema,
  verifySandboxPaymentSchema,
  verifyStripePaymentSchema
} from '../validators/cartOrderValidators.js';

const router = Router();

router.post(
  '/initiate',
  verifyUserToken,
  requireVerifiedUser,
  paymentRateLimiter,
  validateBody(initiatePaymentOrderSchema),
  initiateCheckout
);

router.post(
  '/razorpay/verify',
  verifyUserToken,
  requireVerifiedUser,
  paymentRateLimiter,
  validateBody(verifyRazorpayPaymentSchema),
  verifyRazorpayPayment
);

router.post(
  '/stripe/verify',
  verifyUserToken,
  requireVerifiedUser,
  paymentRateLimiter,
  validateBody(verifyStripePaymentSchema),
  verifyStripePayment
);

router.post(
  '/sandbox/verify',
  verifyUserToken,
  requireVerifiedUser,
  paymentRateLimiter,
  validateBody(verifySandboxPaymentSchema),
  verifySandboxPayment
);

router.post(
  '/cod/confirm',
  verifyUserToken,
  requireVerifiedUser,
  paymentRateLimiter,
  validateBody(confirmCodOrderSchema),
  confirmCodOrder
);

router.post('/webhook/razorpay', handleRazorpayWebhook);
router.post('/webhook/stripe', handleStripeWebhook);

export default router;
