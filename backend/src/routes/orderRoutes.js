import { Router } from 'express';
import {
  cancelMyOrder,
  downloadMyOrderReportPdf,
  getMyOrderById,
  getMyOrders,
  reorderMyOrder,
  resendMyOrderConfirmationEmail
} from '../controllers/orderController.js';
import { verifyUserToken } from '../middleware/authMiddleware.js';
import { otpRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

router.use(verifyUserToken);

router.get('/', getMyOrders);
router.get('/:id', getMyOrderById);
router.get('/:id/report', downloadMyOrderReportPdf);
router.post('/:id/resend-email', otpRateLimiter, resendMyOrderConfirmationEmail);
router.post('/:id/cancel', cancelMyOrder);
router.post('/:id/reorder', reorderMyOrder);

export default router;
