import { Router } from 'express';
import {
  createPartRequest,
  getMyPartRequests
} from '../controllers/partRequestController.js';
import { verifyUserToken } from '../middleware/authMiddleware.js';
import { uploadImagesMiddleware } from '../middleware/uploadMiddleware.js';

const router = Router();

router.use(verifyUserToken);

router.get('/', getMyPartRequests);
router.post('/', uploadImagesMiddleware.single('referenceImage'), createPartRequest);

export default router;
