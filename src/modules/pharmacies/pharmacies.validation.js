import { z } from 'zod';

const statuses = ['Active', 'Onboarding', 'Paused', 'Low Activity'];
const stateCode = z.string().length(2).transform((s) => s.toUpperCase());

export const createPharmacySchema = z.object({
  name: z.string().min(1).max(200),
  code: z.string().min(1).max(20).transform((s) => s.toUpperCase()),
  contactName: z.string().min(1).max(150),
  email: z.string().email().max(255),
  phone: z.string().max(40).optional().nullable(),
  city: z.string().min(1).max(100),
  state: stateCode,
  status: z.enum(statuses).default('Onboarding'),
  licensedStates: z.array(stateCode).min(1),
});

export const updatePharmacySchema = createPharmacySchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const listPharmaciesQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  q: z.string().optional(),
  status: z.enum(statuses).optional(),
  state: stateCode.optional(),
});
