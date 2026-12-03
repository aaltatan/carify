import { z } from 'zod';

import type { FamilyId, UnitRegistry } from './registry';

export type Quantity = { value: number; unit: string };

export function makeQuantitySchema(registry: UnitRegistry) {
  return (id: FamilyId) =>
    z
      .object({ value: z.number().finite(), unit: z.string() })
      .refine((q) => registry.has(id, q.unit), { message: `unit is not a ${id} unit`, path: ['unit'] });
}
