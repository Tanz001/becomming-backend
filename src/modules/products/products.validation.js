import { z } from 'zod';

const categories = [
  'Weight Management',
  'Hormone Therapy',
  'Dermatology',
  'Sexual Wellness',
  'Hair Restoration',
  'Longevity',
];

const forms = ['Injectable', 'Oral Capsule', 'Topical Cream', 'Sublingual Troche', 'Oral Tablet'];
const stateCode = z.string().length(2).transform((s) => s.toUpperCase());

const medicationSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(200),
  dosage: z.string().min(1).max(100),
  form: z.enum(forms),
  strength: z.string().min(1).max(100),
  medicationCost: z.coerce.number().min(0).default(0),
});

const variantSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().min(1).max(120),
  dosageTier: z.string().min(1).max(255),
  priceDelta: z.coerce.number().default(0),
  sku: z.string().min(1).max(80),
});

export const createProductSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(220).optional(),
  category: z.enum(categories),
  description: z.string().max(10000).optional().nullable(),
  shortDescription: z.string().max(500).optional().nullable(),
  imageUrl: z.string().max(500).optional().nullable().or(z.literal('')),
  basePrice: z.coerce.number().min(0).default(0),
  active: z.boolean().default(true),
  monthlyPrice: z.coerce.number().min(0).default(0),
  quarterlyPrice: z.coerce.number().min(0).default(0),
  consultationCost: z.coerce.number().min(0).default(0),
  partnerPrice: z.coerce.number().min(0).default(0),
  markupType: z.enum(['percentage', 'fixed']).default('percentage'),
  markupValue: z.coerce.number().min(0).default(0),
  medications: z.array(medicationSchema).default([]),
  variants: z.array(variantSchema).default([]),
  availableStates: z.array(stateCode).default([]),
  assignedPharmacyIds: z.array(z.string().uuid()).default([]),
});

export const updateProductSchema = createProductSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
  q: z.string().optional(),
  category: z.enum(categories).optional(),
  active: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true' || v === '1')),
});
