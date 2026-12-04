import { z } from 'zod';

import { identifierSchema } from './identifier';
import { insuranceAndRegistrationSchema, purchaseInfoSchema } from './other';
import { specificationSchema } from './specification';
import { tiresSchema } from './tires';

// The first automobile was built in 1886.
export const EARLIEST_VEHICLE_YEAR = 1886;

/** The car itself; its records live in their own tables, not inside the profile. */
export const vehicleProfileSchema = z.object({
  make: z.string().trim().min(1),
  model: z.string().trim().min(1),
  year: z
    .number()
    .int()
    .min(EARLIEST_VEHICLE_YEAR)
    .refine((year) => year <= new Date().getFullYear() + 1, 'year cannot be later than next year'),
  nickname: z.string().optional(),
  identifier: identifierSchema.optional(),
  specification: specificationSchema.optional(),
  tires: tiresSchema.optional(),
  insurance_and_registration: insuranceAndRegistrationSchema.optional(),
  purchase_info: purchaseInfoSchema.optional(),
});

export type VehicleProfile = z.infer<typeof vehicleProfileSchema>;
