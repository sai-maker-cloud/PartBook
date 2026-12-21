import { Router } from 'express';
import {
  adminCreateAdmin,
  adminListAdmins,
  adminListUsers,
  adminUpdateUserStatus,
  getAuditLogs,
  getAdminOverviewStats,
  getCategoryTaxRates,
  upsertCategoryTaxRate
} from '../controllers/adminDashboardController.js';
import {
  adminDownloadOrderReportPdf,
  adminExportOrdersCsv,
  adminGetOrderById,
  adminListOrders,
  adminUpdateOrderStatus
} from '../controllers/orderController.js';
import {
  adminListPartRequests,
  adminUpdatePartRequest
} from '../controllers/partRequestController.js';
import {
  adminCreateProduct,
  adminDeleteProduct,
  adminGetStockHistory,
  adminListProducts,
  adminRestockProduct,
  adminUpdateProduct
} from '../controllers/productController.js';
import { requireSuperAdmin, verifyAdminToken } from '../middleware/authMiddleware.js';
import { uploadImagesMiddleware } from '../middleware/uploadMiddleware.js';
import { validateBody } from '../middleware/validateMiddleware.js';
import {
  createAdminSchema,
  updateOrderStatusSchema,
  updatePartRequestStatusSchema,
  updateTaxRateSchema,
  updateUserStatusSchema
} from '../validators/adminValidators.js';
import { restockSchema } from '../validators/productValidators.js';

const router = Router();

// Strictly blocks all standard user tokens; requires valid Admin JWT
router.use(verifyAdminToken);

// Prevent browser/proxy caching on all live admin operational data
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// KPI Overview & Audit Logs
router.get('/overview', getAdminOverviewStats);
router.get('/audit-logs', getAuditLogs);

// Users & RBAC Admin Accounts
router.get('/users', adminListUsers);
router.patch('/users/:id/status', validateBody(updateUserStatusSchema), adminUpdateUserStatus);
router.get('/admins', requireSuperAdmin, adminListAdmins);
router.post('/admins', requireSuperAdmin, validateBody(createAdminSchema), adminCreateAdmin);

// Category Tax Rates (GST)
router.get('/tax-rates', getCategoryTaxRates);
router.put('/tax-rates', validateBody(updateTaxRateSchema), upsertCategoryTaxRate);

// Products + Dual Photo Input (Camera Capture / File Upload) + Dynamic Stock
router.get('/products', adminListProducts);
router.post('/products', uploadImagesMiddleware.array('images', 6), adminCreateProduct);
router.put('/products/:id', uploadImagesMiddleware.array('images', 6), adminUpdateProduct);
router.delete('/products/:id', adminDeleteProduct);
router.post('/products/:id/restock', validateBody(restockSchema), adminRestockProduct);
router.get('/stock-history', adminGetStockHistory);
router.get('/products/:id/stock-history', adminGetStockHistory);

// Orders & CSV Export
router.get('/orders', adminListOrders);
router.get('/orders/export/csv', adminExportOrdersCsv);
router.get('/orders/:id', adminGetOrderById);
router.get('/orders/:id/report', adminDownloadOrderReportPdf);
router.patch('/orders/:id/status', validateBody(updateOrderStatusSchema), adminUpdateOrderStatus);

// Unavailable Part Requests
router.get('/part-requests', adminListPartRequests);
router.patch(
  '/part-requests/:id/status',
  validateBody(updatePartRequestStatusSchema),
  adminUpdatePartRequest
);

export default router;
