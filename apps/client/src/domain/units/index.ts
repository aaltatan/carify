import { ALL_FAMILIES } from './families';
import { makeQuantitySchema, type Quantity } from './quantity';
import { type FamilyId, UnitRegistry } from './registry';

export * from './registry';
export { type Quantity } from './quantity';

export const units = ALL_FAMILIES.reduce((registry, family) => registry.register(family), new UnitRegistry());

export const quantitySchema = makeQuantitySchema(units);

export function convertQuantity(quantity: Quantity, id: FamilyId, to: string): Quantity {
  return { value: units.convert(quantity.value, id, quantity.unit, to), unit: to };
}

export function labelKey(id: FamilyId, unit: string): string {
  return `units.${id}.${unit}`;
}
