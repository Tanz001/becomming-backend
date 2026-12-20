import { z } from 'zod';

export const listPaymentsQuerySchema = z.object({
  status: z.enum(['Succeeded', 'Pending', 'Failed', 'Refunded', 'Disputed']).optional(),
  method: z.enum(['PayPal', 'Card', 'ACH', 'Wire', 'Invoice']).optional(),
  kind: z.enum(['platform', 'monthly']).optional(),
  partnerId: z.string().uuid().optional(),
  q: z.string().max(200).optional(),
});
