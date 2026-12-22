import { Router } from 'express';
import { getSitemapXml } from '../controllers/sitemapController.js';
import { issueCsrfToken } from '../middleware/csrfMiddleware.js';
import adminAuthRoutes from './adminAuthRoutes.js';
import adminRoutes from './adminRoutes.js';
import cartRoutes from './cartRoutes.js';
import orderRoutes from './orderRoutes.js';
import partRequestRoutes from './partRequestRoutes.js';
import paymentRoutes from './paymentRoutes.js';
import productRoutes from './productRoutes.js';
import userAuthRoutes from './userAuthRoutes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    service: 'partbook-backend',
    timestamp: new Date().toISOString()
  });
});

router.get('/csrf-token', issueCsrfToken);
router.get('/sitemap.xml', getSitemapXml);

// User Portal Routes
router.use('/auth', userAuthRoutes);
router.use('/products', productRoutes);
router.use('/cart', cartRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/part-requests', partRequestRoutes);

// Isolated Admin Portal Routes
router.use('/admin/auth', adminAuthRoutes);
router.use('/admin', adminRoutes);

export default router;
