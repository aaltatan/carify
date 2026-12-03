import { z } from 'zod';

import { LICENSE_PLATE_TYPES } from '../enums';

export const VIN_LENGTH = 17;

// A VIN never contains I, O or Q, to avoid confusion with 1 and 0.
const VIN_FORBIDDEN = /[IOQ]/;

export const licensePlateSchema = z.object({
  value: z.string().min(1),
  type: z.enum(LICENSE_PLATE_TYPES).default('temporary'),
  pattern: z
    .string()
    .refine((pattern) => {
      try {
        new RegExp(pattern);

        return true;
      } catch {
        return false;
      }
    }, 'invalid license plate pattern')
    .optional(),
});

export const vinSchema = z
  .string()
  .transform((vin) => vin.trim().toUpperCase())
  .refine((vin) => vin.length === VIN_LENGTH, `VIN must be exactly ${VIN_LENGTH} characters long`)
  .refine((vin) => !VIN_FORBIDDEN.test(vin), 'VIN must not contain the letters I, O or Q');

// Both parts are optional in Carify: a car can be saved with make, model and year only.
export const identifierSchema = z.object({
  vin: vinSchema.optional(),
  license_plate: licensePlateSchema.optional(),
});

export type LicensePlate = z.infer<typeof licensePlateSchema>;
export type Identifier = z.infer<typeof identifierSchema>;
