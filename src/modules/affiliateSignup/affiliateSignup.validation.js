import { z } from 'zod';

const stateCode = z.string().length(2).transform((s) => s.toUpperCase());

export const affiliateSignupSchema = z
  .object({
    name: z.string().min(2).max(200),
    contactName: z.string().min(2).max(150),
    email: z.string().email().max(255),
    phone: z.string().max(40).optional().nullable().or(z.literal('')),
    city: z.string().min(1).max(100),
    state: stateCode,
    subdomain: z
      .string()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9-]+$/, 'Store address can only use lowercase letters, numbers, and hyphens')
      .optional()
      .or(z.literal('')),
    password: z.string().min(8).max(100),
    confirmPassword: z.string().min(8).max(100),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Password and confirmation do not match',
    path: ['confirmPassword'],
  });
