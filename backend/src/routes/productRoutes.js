import { Router } from 'express';
import {
  autocompleteProducts,
  getProductById,
  listProducts
} from '../controllers/productController.js';
import { validateQuery } from '../middleware/validateMiddleware.js';
import { productQuerySchema } from '../validators/productValidators.js';

const router = Router();

router.get('/', validateQuery(productQuerySchema), listProducts);
router.get('/autocomplete', autocompleteProducts);
router.get('/:id', getProductById);

export default router;
