import { z } from 'zod';

export const patientSignupContextSchema = z.object({
  store: z.string().trim().max(80).optional().default(''),
  host: z.string().trim().max(255).optional().default(''),
});

export const patientSignupSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(255),
    phone: z.string().trim().max(40).optional().nullable().or(z.literal('')),
    password: z.string().min(8).max(100),
    confirmPassword: z.string().min(8).max(100),
    store: z.string().trim().max(80).optional().default(''),
    host: z.string().trim().max(255).optional().default(''),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Password and confirmation do not match',
    path: ['confirmPassword'],
  });
