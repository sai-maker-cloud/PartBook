import { Router } from 'express';
import {
  getAdminProfile,
  loginAdmin,
  logoutAdmin,
  refreshAdminSession
} from '../controllers/adminAuthController.js';
import { verifyAdminToken } from '../middleware/authMiddleware.js';
import { verifyCsrfProtection } from '../middleware/csrfMiddleware.js';
import { authRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import { adminLoginSchema } from '../validators/adminValidators.js';

const router = Router();

router.post('/login', authRateLimiter, validateBody(adminLoginSchema), loginAdmin);
router.post('/refresh', verifyCsrfProtection, refreshAdminSession);
router.post('/logout', verifyCsrfProtection, logoutAdmin);
router.get('/me', verifyAdminToken, getAdminProfile);

export default router;
