import { Router } from 'express';
import { createReturnTicket, getMyReturnTickets } from '../controllers/returnController.js';
import { requireVerifiedUser, verifyUserToken } from '../middleware/authMiddleware.js';
import { uploadImagesMiddleware } from '../middleware/uploadMiddleware.js';

const router = Router();

router.use(verifyUserToken);

router.get('/', getMyReturnTickets);
router.post('/', requireVerifiedUser, uploadImagesMiddleware.array('evidence', 4), createReturnTicket);

export default router;
