import { z } from 'zod';

export const updateAffiliateFeesSchema = z.object({
  setupFee: z.coerce.number().min(0),
  monthlyFee: z.coerce.number().min(0),
});
