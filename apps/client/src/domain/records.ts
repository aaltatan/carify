import type { FuelLog } from './schemas/records';
import { type Quantity, units } from './units';

type WithOdometer = FuelLog & { odometer: Quantity };

const hasOdometer = (log: FuelLog): log is WithOdometer => log.odometer !== undefined;

const byDate = (a: FuelLog, b: FuelLog) => a.date.localeCompare(b.date);

const km = (q: Quantity) => units.convert(q.value, 'length', q.unit, 'km');

/** One full tank to the next: the day it closed, the km driven and the litres burned. */
export type FuelSegment = { date: string; km: number; litres: number };

/**
 * The stretches between consecutive full-tank refuellings with an odometer. Every litre added
 * after one full tank, partial fills included, was burned covering the distance to the next one.
 */
export function fuelSegments(logs: FuelLog[]): FuelSegment[] {
  const ordered = [...logs].sort(byDate);

  const segments: FuelSegment[] = [];

  let lastFullKm: number | null = null;

  let added = 0;

  for (const log of ordered) {
    added += units.convert(log.volume.value, 'volume', log.volume.unit, 'l');

    if (!log.is_full_tank || !hasOdometer(log)) {
      continue;
    }

    const at = km(log.odometer);

    if (lastFullKm !== null && at > lastFullKm) {
      segments.push({ date: log.date, km: at - lastFullKm, litres: added });
    }

    lastFullKm = at;

    added = 0;
  }

  return segments;
}

const efficiencyOf = (segments: FuelSegment[], unit: string): Quantity | null => {
  const distance = segments.reduce((sum, s) => sum + s.km, 0);

  const volume = segments.reduce((sum, s) => sum + s.litres, 0);

  if (distance === 0 || volume <= 0) {
    return null;
  }

  return { value: units.convert(distance / volume, 'fuel_efficiency', 'km/L', unit), unit };
};

/** Average efficiency over every full-tank stretch. */
export function averageFuelEfficiency(logs: FuelLog[], unit = 'km/L'): Quantity | null {
  return efficiencyOf(fuelSegments(logs), unit);
}

/** Efficiency per month of the year, by the month each stretch ended in; null where none ended. */
export function efficiencyByMonth(logs: FuelLog[], year: number, unit = 'km/L'): (Quantity | null)[] {
  const segments = fuelSegments(logs);

  return Array.from({ length: 12 }, (_, m) =>
    efficiencyOf(
      segments.filter((s) => s.date.startsWith(`${year}-${String(m + 1).padStart(2, '0')}-`)),
      unit,
    ),
  );
}

/** Average price per litre (minor units) per month of the year, from fills with a total price; null where none. */
export function fuelPriceByMonth(logs: FuelLog[], year: number): (number | null)[] {
  const paid = new Array<number>(12).fill(0);

  const litres = new Array<number>(12).fill(0);

  for (const log of logs) {
    if (log.total_price_minor === undefined || !log.date.startsWith(`${year}-`)) {
      continue;
    }

    const m = Number(log.date.slice(5, 7)) - 1;

    paid[m] += log.total_price_minor;

    litres[m] += units.convert(log.volume.value, 'volume', log.volume.unit, 'l');
  }

  return paid.map((p, m) => (litres[m] > 0 ? p / litres[m] : null));
}

export function totalDistance(logs: FuelLog[], unit = 'km'): number {
  const ordered = logs.filter(hasOdometer).sort(byDate);

  if (ordered.length < 2) {
    return 0;
  }

  const driven = km(ordered[ordered.length - 1].odometer) - km(ordered[0].odometer);

  return units.convert(driven, 'length', 'km', unit);
}
