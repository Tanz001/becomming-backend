import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const updateStorefrontSchema = z.object({
  brandName: z.string().min(1).max(200).optional(),
  tagline: z.string().max(255).optional().nullable(),
  logoUrl: z.string().max(500).optional().nullable().or(z.literal('')),
  faviconUrl: z.string().max(500).optional().nullable().or(z.literal('')),
  primaryColor: hexColor.optional(),
  accentColor: hexColor.optional(),
  supportEmail: z.string().email().optional().nullable().or(z.literal('')),
  customDomain: z.string().max(255).optional().nullable().or(z.literal('')),
  isPublished: z.boolean().optional(),
  metaTitle: z.string().max(160).optional().nullable(),
  metaDescription: z.string().max(320).optional().nullable(),
});

export const updatePricesSchema = z.object({
  prices: z
    .array(
      z.object({
        productId: z.string().uuid(),
        customPrice: z.coerce.number().min(0).nullable().optional(),
      })
    )
    .min(1),
});

const payoutMethods = ['ach', 'paypal', 'wire', 'check'];

export const updateSettingsSchema = z.object({
  contactName: z.string().min(1).max(120).optional(),
  phone: z.string().max(40).optional().nullable().or(z.literal('')),
  city: z.string().max(80).optional().nullable().or(z.literal('')),
  state: z.string().max(2).optional().nullable().or(z.literal('')),
  legalName: z.string().min(1).max(200).optional(),
  billingEmail: z.string().email().optional().nullable().or(z.literal('')),
  payoutMethod: z.enum(payoutMethods).optional(),
  payoutEmail: z.string().email().optional().nullable().or(z.literal('')),
  bankName: z.string().max(120).optional().nullable().or(z.literal('')),
  accountLast4: z.string().max(4).optional().nullable().or(z.literal('')),
});
