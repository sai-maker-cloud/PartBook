import { z } from 'zod';

export const productQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  brand: z.string().trim().max(120).optional(),
  make: z.string().trim().max(80).optional(),
  model: z.string().trim().max(80).optional(),
  year: z.coerce.number().int().min(1950).max(2035).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  stockStatus: z.enum(['all', 'in_stock', 'low_stock', 'out_of_stock']).optional().default('all'),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).optional().default('newest'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(60).optional().default(16),
  lang: z.string().trim().max(16).optional()
});

export const technicalSpecSchema = z.object({
  key: z.string().trim().min(1).max(100),
  value: z.string().trim().min(1).max(300)
});

export const vehicleCompatibilitySchema = z
  .object({
    make: z.string().trim().min(1).max(80),
    model: z.string().trim().min(1).max(80),
    yearFrom: z.coerce.number().int().min(1950).max(2035),
    yearTo: z.coerce.number().int().min(1950).max(2035),
    engine: z.string().trim().max(100).optional().default('')
  })
  .refine((v) => v.yearFrom <= v.yearTo, {
    message: 'yearFrom must be less than or equal to yearTo',
    path: ['yearTo']
  });

const baseProductObjectSchema = z.object({
  name: z.string().trim().min(3).max(240),
  partNumber: z.string().trim().min(2).max(120).optional(),
  sku: z.string().trim().min(2).max(60).optional(),
  oemNumber: z.string().trim().min(2).max(120).optional(),
  brand: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(4000),
  price: z.coerce.number().positive(),
  taxRate: z.coerce.number().min(0).max(100).nullable().optional(),
  stock: z.coerce.number().int().min(0),
  lowStockThreshold: z.coerce.number().int().min(1).max(500).optional().default(5),
  isActive: z.boolean().optional().default(true),
  technicalSpecs: z.array(technicalSpecSchema).optional().default([]),
  compatibleVehicles: z.array(vehicleCompatibilitySchema).optional().default([]),
  cameraImages: z.array(z.string().min(20)).max(6).optional().default([]),
  existingImages: z
    .array(
      z.object({
        url: z.string().url(),
        publicId: z.string().optional().default(''),
        source: z.enum(['camera', 'upload', 'seed']).optional().default('upload'),
        isPrimary: z.boolean().optional().default(false)
      })
    )
    .optional()
    .default([])
});

export const createProductSchema = baseProductObjectSchema.superRefine((data, ctx) => {
  if (!data.partNumber && !data.sku && !data.oemNumber) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['partNumber'],
      message: 'Part number is required'
    });
  }
});

export const updateProductSchema = baseProductObjectSchema.partial();

export const restockSchema = z.object({
  addQuantity: z.coerce.number().int().positive().max(100000),
  note: z.string().trim().max(300).optional().default('')
});
