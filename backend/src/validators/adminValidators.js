import { z } from 'zod';
import { ORDER_STATUSES, PART_REQUEST_STATUSES, RETURN_STATUSES } from '../config/constants.js';

export const adminLoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  trackingNumber: z.string().trim().max(100).optional(),
  courierName: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional()
});

export const updatePartRequestStatusSchema = z.object({
  status: z.enum(PART_REQUEST_STATUSES),
  linkedProductId: z.string().regex(/^[0-9a-fA-F]{24}$/).nullable().optional(),
  adminNotes: z.string().trim().max(1000).optional()
});

export const updateReturnStatusSchema = z.object({
  status: z.enum(RETURN_STATUSES),
  adminNotes: z.string().trim().max(1000).optional()
});

export const updateTaxRateSchema = z.object({
  category: z.string().trim().min(2).max(120),
  gstPercentage: z.coerce.number().min(0).max(50),
  hsnCode: z.string().trim().max(20).optional().default('')
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
  isVerified: z.boolean().optional()
});

export const createAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(255),
  password: z.string().min(10).max(128),
  role: z.enum(['admin', 'super_admin']).optional().default('admin')
});
