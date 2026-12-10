import { z } from 'zod';

const statuses = ['Active', 'Pending', 'Paused', 'Churned'];
const tiers = ['Strategic', 'Growth', 'Emerging'];
const payoutMethods = ['ach', 'paypal', 'wire', 'check'];
const stateCode = z.string().length(2).transform((s) => s.toUpperCase());
const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

const storefrontSchema = z.object({
  brandName: z.string().min(1).max(200),
  tagline: z.string().max(255).optional().nullable(),
  logoUrl: z.string().max(500).optional().nullable().or(z.literal('')),
  faviconUrl: z.string().max(500).optional().nullable().or(z.literal('')),
  primaryColor: hexColor.default('#0B0B10'),
  accentColor: hexColor.default('#F5A623'),
  supportEmail: z.string().email().optional().nullable().or(z.literal('')),
  subdomain: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Subdomain must be lowercase letters, numbers, hyphens'),
  customDomain: z.string().max(255).optional().nullable().or(z.literal('')),
  isPublished: z.boolean().default(false),
  metaTitle: z.string().max(160).optional().nullable(),
  metaDescription: z.string().max(320).optional().nullable(),
});

const accountSchema = z.object({
  legalName: z.string().max(200).optional().nullable(),
  billingEmail: z.string().email().optional().nullable().or(z.literal('')),
  taxIdMasked: z.string().max(40).optional().nullable(),
  payoutMethod: z.enum(payoutMethods).default('ach'),
  payoutEmail: z.string().email().optional().nullable().or(z.literal('')),
  bankName: z.string().max(120).optional().nullable(),
  accountLast4: z.string().regex(/^\d{4}$/).optional().nullable().or(z.literal('')),
});

const commissionSchema = z.object({
  defaultType: z.enum(['percentage', 'fixed']).default('percentage'),
  defaultRate: z.coerce.number().min(0).default(10),
  rules: z
    .array(
      z.object({
        productId: z.string().uuid().optional().nullable(),
        type: z.enum(['percentage', 'fixed']),
        rate: z.coerce.number().min(0),
      })
    )
    .default([]),
});

const domainSchema = z.object({
  host: z.string().min(3).max(255),
  type: z.enum(['subdomain', 'custom']).default('custom'),
  isPrimary: z.boolean().default(false),
});

const affiliateProductSchema = z.object({
  productId: z.string().uuid(),
  enabled: z.boolean().default(true),
  /** Affiliate selling price; null = use master base price */
  customPrice: z.coerce.number().min(0).nullable().optional(),
});

export const createAffiliateSchema = z.object({
  name: z.string().min(1).max(200),
  code: z.string().min(1).max(40).transform((s) => s.toUpperCase()),
  contactName: z.string().min(1).max(150),
  email: z.string().email().max(255),
  phone: z.string().max(40).optional().nullable(),
  city: z.string().min(1).max(100),
  state: stateCode,
  status: z.enum(statuses).default('Pending'),
  tier: z.enum(tiers).default('Emerging'),
  contractStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(5000).optional().nullable(),
  storefront: storefrontSchema,
  account: accountSchema.optional(),
  commission: commissionSchema.optional(),
  domains: z.array(domainSchema).optional(),
  /** @deprecated prefer `products` with customPrice */
  productIds: z.array(z.string().uuid()).optional(),
  products: z.array(affiliateProductSchema).optional(),
});

export const updateAffiliateSchema = createAffiliateSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const listAffiliatesQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  q: z.string().optional(),
  status: z.enum(statuses).optional(),
  tier: z.enum(tiers).optional(),
});
