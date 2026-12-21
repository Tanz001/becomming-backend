import { z } from 'zod';

export const checkoutCartSchema = z.object({
  store: z.string().trim().max(80).optional().default(''),
  host: z.string().trim().max(255).optional().default(''),
  channel: z.enum(['landing', 'storefront']).optional(),
  promoCode: z.string().trim().max(40).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(36),
        plan: z.enum(['monthly', 'quarterly']).default('monthly'),
        quantity: z.coerce.number().int().min(1).max(10),
      })
    )
    .min(1)
    .max(20),
  customer: z.object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(255),
    phone: z.string().trim().min(7).max(40),
    address: z.string().trim().min(1).max(255),
    apt: z.string().trim().max(80).optional().default(''),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().min(2).max(80),
    zip: z.string().trim().min(5).max(20),
  }),
});
