import { z } from 'zod';

const specialties = [
  'Weight Care',
  'Hormone Therapy',
  'Sexual Health',
  'Dermatology',
  'Hair Restoration',
  'Mental Health',
  'Primary Care',
  'Longevity',
];

const statuses = ['Active', 'Pending', 'Inactive', 'Suspended'];

const stateCode = z
  .string()
  .length(2)
  .transform((s) => s.toUpperCase());

export const createProviderSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  credentials: z.string().min(1).max(50).default('MD'),
  email: z.string().email().max(255),
  phone: z.string().max(40).optional().nullable(),
  npi: z.string().regex(/^\d{10}$/, 'NPI must be 10 digits'),
  specialty: z.enum(specialties),
  status: z.enum(statuses).default('Pending'),
  licensedStates: z.array(stateCode).min(1),
  notes: z.string().max(5000).optional().nullable(),
});

export const updateProviderSchema = createProviderSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field is required' }
);

export const listProvidersQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  q: z.string().optional(),
  status: z.enum(statuses).optional(),
  specialty: z.enum(specialties).optional(),
  state: stateCode.optional(),
});
