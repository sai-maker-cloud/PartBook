import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const addToCartSchema = z
  .object({
    productId: z.string().regex(objectIdRegex, 'Invalid product ID'),
    quantity: z.coerce.number().int().min(1).max(500)
  })
  .strict();

export const updateCartItemSchema = z
  .object({
    quantity: z.coerce.number().int().min(0).max(500)
  })
  .strict();

export const initiatePaymentOrderSchema = z
  .object({
    provider: z.enum(['razorpay', 'stripe', 'sandbox', 'cod']).default('razorpay'),
    deliveryAddress: z.string().trim().min(8).max(600).optional(),
    recipientName: z.string().trim().max(200).optional(),
    shopName: z.string().trim().max(200).optional(),
    notes: z.string().trim().max(500).optional(),
    directItem: z
      .object({
        productId: z.string().regex(objectIdRegex),
        quantity: z.coerce.number().int().min(1).max(500)
      })
      .strict()
      .optional()
  })
  .strict();

export const verifyRazorpayPaymentSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  razorpayOrderId: z.string().min(4),
  razorpayPaymentId: z.string().min(4),
  razorpaySignature: z.string().min(10),
  paymentMethod: z.string().trim().max(50).optional().default('upi')
});

export const verifyStripePaymentSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  paymentIntentId: z.string().min(4)
});

export const verifySandboxPaymentSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  paymentMethod: z.enum(['upi', 'card', 'netbanking']).optional().default('upi')
});

export const confirmCodOrderSchema = z
  .object({
    orderId: z.coerce.number().int().positive(),
    clearCart: z.boolean().optional().default(true)
  })
  .strict();

export const createPartRequestSchema = z.object({
  partName: z.string().trim().min(2).max(200),
  vehicleMake: z.string().trim().min(2).max(80),
  vehicleModel: z.string().trim().min(1).max(80),
  vehicleYear: z.string().trim().min(2).max(20),
  chassisNumber: z
    .string()
    .trim()
    .max(60)
    .optional()
    .default('')
    .transform((val) => val.toUpperCase())
    .refine(
      (val) => val === '' || (val.length >= 4 && /^[A-Z0-9\-/\s]+$/.test(val)),
      'Chassis number must be 4-60 characters (letters, numbers, hyphens, or slashes)'
    ),
  requiredQuantity: z.coerce.number().int().min(1).max(10000),
  description: z.string().trim().min(5).max(2000)
});

export const createReturnTicketSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  orderItemId: z.coerce.number().int().positive().optional(),
  type: z.enum(['return', 'replacement']).default('replacement'),
  reason: z.string().trim().min(4).max(200),
  description: z.string().trim().min(10).max(2000)
});
