import { interpolatedFamily, linearFamily, tableFamily, type UnitFamily } from './registry';

// Factors are the size of one unit in the family's base unit, copied from car-care's convertors.

export const length = linearFamily('length', 'm', {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1_000,
  in: 0.0254,
  mi: 1_609.344,
});

export const mass = linearFamily('mass', 'kg', {
  g: 0.001,
  kg: 1,
  lb: 0.45359237,
  oz: 0.028349523125,
  ton: 1_000,
  short_ton: 907.18474,
  long_ton: 1_016.0469088,
});

export const volume = linearFamily('volume', 'l', {
  l: 1,
  ml: 0.001,
  cc: 0.001,
  m3: 1_000,
  in3: 0.016387064,
  ft3: 28.316846592,
  gal: 3.785411784,
  uk_gal: 4.54609,
});

export const pressure = linearFamily('pressure', 'psi', {
  psi: 1,
  bar: 14.5037737734,
  kPa: 0.1450377377,
});

export const speed = linearFamily('speed', 'km/h', { 'km/h': 1, 'mi/h': 1.609344 });

// mi/gal is US gallons.
export const fuelEfficiency = linearFamily('fuel_efficiency', 'mi/gal', {
  'mi/gal': 1,
  'km/L': 2.35214583,
});

export const energy = linearFamily('energy', 'kWh', {
  kWh: 1,
  Wh: 0.001,
  MJ: 1 / 3.6,
  kJ: 1 / 3_600,
  J: 1 / 3_600_000,
});

export const voltage = linearFamily('voltage', 'V', { mV: 0.001, V: 1, kV: 1_000 });

// Temperature scales are affine, not proportional, so every pair is written out.
export const temperature = tableFamily('temperature', 'C', {
  'C->F': (c) => (c * 9) / 5 + 32,
  'F->C': (f) => ((f - 32) * 5) / 9,
  'C->K': (c) => c + 273.15,
  'K->C': (k) => k - 273.15,
  'F->K': (f) => ((f - 32) * 5) / 9 + 273.15,
  'K->F': (k) => ((k - 273.15) * 9) / 5 + 32,
});

// Resting voltage of a 12 V lead-acid battery by state of charge.
export const BATTERY_VOLTAGE_BY_PERCENTAGE = [
  [0, 11.8],
  [10, 11.95],
  [20, 12.05],
  [30, 12.14],
  [40, 12.23],
  [50, 12.32],
  [60, 12.4],
  [70, 12.47],
  [80, 12.55],
  [90, 12.62],
  [100, 12.7],
] as const;

export const batteryLevel = interpolatedFamily(
  'battery_level',
  '%',
  'V',
  BATTERY_VOLTAGE_BY_PERCENTAGE,
);

export const ALL_FAMILIES: readonly UnitFamily[] = [
  length,
  mass,
  volume,
  pressure,
  speed,
  fuelEfficiency,
  energy,
  voltage,
  temperature,
  batteryLevel,
];
