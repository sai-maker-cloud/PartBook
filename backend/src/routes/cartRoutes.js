import { Router } from 'express';
import {
  addToCart,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem
} from '../controllers/cartController.js';
import { verifyUserToken } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import { addToCartSchema, updateCartItemSchema } from '../validators/cartOrderValidators.js';

const router = Router();

router.use(verifyUserToken);

router.get('/', getCart);
router.post('/items', validateBody(addToCartSchema), addToCart);
router.put('/items/:productId', validateBody(updateCartItemSchema), updateCartItem);
router.delete('/items/:productId', removeCartItem);
router.delete('/', clearCart);

export default router;
