import { z } from 'zod';

export const updateSettingsSchema = z.object({
  firstName: z.string().min(1).max(100).optional(),
  lastName: z.string().min(1).max(100).optional(),
  phone: z.string().max(40).optional().nullable().or(z.literal('')),
  shippingAddress: z.string().max(255).optional().nullable().or(z.literal('')),
  shippingApt: z.string().max(80).optional().nullable().or(z.literal('')),
  shippingCity: z.string().max(100).optional().nullable().or(z.literal('')),
  shippingState: z.string().max(80).optional().nullable().or(z.literal('')),
  shippingZip: z.string().max(20).optional().nullable().or(z.literal('')),
});

export const listOrdersQuerySchema = z.object({
  status: z.string().max(40).optional(),
  q: z.string().max(120).optional(),
});
