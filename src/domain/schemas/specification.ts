import { z } from 'zod';

import {
  ASPIRATION_TYPES,
  BODY_STYLES,
  DRIVETRAIN_TYPES,
  FUEL_TYPES,
  TRANSMISSION_TYPES,
} from '../enums';
import { type Quantity, quantitySchema, units } from '../units';

export const engineSchema = z.object({
  cylinders_count: z.number().int().min(1).default(4),
  cylinder_size: quantitySchema('volume').default({ value: 375, unit: 'cc' }),
  valve_count: z.number().int().min(0).optional(),
  aspiration: z.enum(ASPIRATION_TYPES).default('naturally_aspirated'),
});

export const batterySchema = z.object({
  capacity: quantitySchema('energy').default({ value: 50, unit: 'kWh' }),
  voltage: quantitySchema('voltage').default({ value: 12, unit: 'V' }),
  state_of_charge: quantitySchema('battery_level').optional(),
});

export const fuelSchema = z.object({
  type: z.enum(FUEL_TYPES).default('gasoline'),
  tank_capacity: quantitySchema('volume').default({ value: 45, unit: 'l' }),
  efficiency: quantitySchema('fuel_efficiency').default({ value: 12, unit: 'km/L' }),
});

export const dimensionsSchema = z.object({
  length: quantitySchema('length'),
  width: quantitySchema('length'),
  height: quantitySchema('length'),
  wheelbase: quantitySchema('length').optional(),
});

export const specificationSchema = z.object({
  color: z.string(),
  body_style: z.enum(BODY_STYLES),
  transmission_type: z.enum(TRANSMISSION_TYPES).default('auto'),
  drivetrain: z.enum(DRIVETRAIN_TYPES).default('front'),
  engine: engineSchema,
  fuel: fuelSchema,
  battery: batterySchema.optional(),
  dimensions: dimensionsSchema.optional(),
  doors_count: z.number().int().min(1).optional(),
  seats_count: z.number().int().min(1).optional(),
  horsepower: z.number().int().min(0).optional(),
});

export type Engine = z.infer<typeof engineSchema>;
export type Battery = z.infer<typeof batterySchema>;
export type Specification = z.infer<typeof specificationSchema>;

export function engineSize(engine: Engine): Quantity {
  return { value: engine.cylinders_count * engine.cylinder_size.value, unit: engine.cylinder_size.unit };
}

export function stateOfChargePercentage(battery: Battery): number | null {
  const soc = battery.state_of_charge;

  if (soc === undefined) {
    return null;
  }

  return units.convert(soc.value, 'battery_level', soc.unit, '%');
}
