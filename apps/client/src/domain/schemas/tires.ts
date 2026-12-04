import { z } from 'zod';

import { TIRE_CONSTRUCTIONS } from '../enums';
import { LOAD_INDEX_IN_LBS, MAX_SPEED_INDEX_IN_KMH } from '../tires/etrto';
import { quantitySchema, units } from '../units';

const pressure = quantitySchema('pressure');

export const tirePressureSchema = z.object({
  front_left: pressure,
  front_right: pressure,
  rear_left: pressure,
  rear_right: pressure,
});

const DEFAULT_PRESSURE = { value: 33, unit: 'psi' };

export const tiresSchema = z.object({
  width: quantitySchema('length').default({ value: 205, unit: 'mm' }),
  aspect_ratio: z.number().min(0).max(1).default(0.55),
  construction: z.enum(TIRE_CONSTRUCTIONS).default('R'),
  rim_diameter: quantitySchema('length').default({ value: 16, unit: 'in' }),
  load_index: z
    .number()
    .int()
    .refine((index) => index in LOAD_INDEX_IN_LBS, 'invalid load index')
    .default(91),
  max_speed_index: z
    .string()
    .transform((index) => index.trim().toUpperCase())
    .refine((index) => index in MAX_SPEED_INDEX_IN_KMH, 'invalid speed index')
    .default('H'),
  wear_rating: z.string().optional(),
  traction_rating: z.string().optional(),
  temperature_rating: z.string().optional(),
  default_pressure: tirePressureSchema.default({
    front_left: DEFAULT_PRESSURE,
    front_right: DEFAULT_PRESSURE,
    rear_left: DEFAULT_PRESSURE,
    rear_right: DEFAULT_PRESSURE,
  }),
});

export type TirePressure = z.infer<typeof tirePressureSchema>;
export type Tires = z.infer<typeof tiresSchema>;

const inMm = (q: { value: number; unit: string }) => units.convert(q.value, 'length', q.unit, 'mm');

export function tireSectionHeight(tires: Tires): number {
  return inMm(tires.width) * tires.aspect_ratio;
}

export function tireOverallDiameter(tires: Tires): number {
  return inMm(tires.rim_diameter) + 2 * tireSectionHeight(tires);
}

export function tireSizeCode(tires: Tires): string {
  const width = inMm(tires.width).toFixed(0);

  const ratio = (tires.aspect_ratio * 100).toFixed(0);

  const rim = units.convert(tires.rim_diameter.value, 'length', tires.rim_diameter.unit, 'in').toFixed(0);

  // A load index of 100 or more is written between brackets.
  const load = tires.load_index >= 100 ? `(${tires.load_index})` : String(tires.load_index);

  return `${width}/${ratio} ${tires.construction}${rim} ${load}${tires.max_speed_index}`;
}

export function tireLoad(tires: Tires, unit = 'kg'): number {
  return units.convert(LOAD_INDEX_IN_LBS[tires.load_index], 'mass', 'lb', unit);
}

export function tireMaxSpeed(tires: Tires, unit = 'mi/h'): number {
  return units.convert(MAX_SPEED_INDEX_IN_KMH[tires.max_speed_index], 'speed', 'km/h', unit);
}

export function convertPressure(pressures: TirePressure, unit: string): TirePressure {
  const to = (q: { value: number; unit: string }) => ({
    value: units.convert(q.value, 'pressure', q.unit, unit),
    unit,
  });

  return {
    front_left: to(pressures.front_left),
    front_right: to(pressures.front_right),
    rear_left: to(pressures.rear_left),
    rear_right: to(pressures.rear_right),
  };
}
