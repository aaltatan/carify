import type { FuelLog } from './schemas/records';
import { type Quantity, units } from './units';

type WithOdometer = FuelLog & { odometer: Quantity };

const hasOdometer = (log: FuelLog): log is WithOdometer => log.odometer !== undefined;

const byDate = (a: FuelLog, b: FuelLog) => a.date.localeCompare(b.date);

const km = (q: Quantity) => units.convert(q.value, 'length', q.unit, 'km');

/**
 * Average efficiency between consecutive full-tank refuellings with an odometer. Every litre added
 * after one full tank, partial fills included, was burned covering the distance to the next one.
 */
export function averageFuelEfficiency(logs: FuelLog[], unit = 'km/L'): Quantity | null {
  const ordered = [...logs].sort(byDate);

  let distance = 0;

  let volume = 0;

  let lastFullKm: number | null = null;

  let added = 0;

  for (const log of ordered) {
    added += units.convert(log.volume.value, 'volume', log.volume.unit, 'l');

    if (!log.is_full_tank || !hasOdometer(log)) {
      continue;
    }

    const at = km(log.odometer);

    if (lastFullKm !== null && at > lastFullKm) {
      distance += at - lastFullKm;

      volume += added;
    }

    lastFullKm = at;

    added = 0;
  }

  if (distance === 0 || volume <= 0) {
    return null;
  }

  return { value: units.convert(distance / volume, 'fuel_efficiency', 'km/L', unit), unit };
}

export function totalDistance(logs: FuelLog[], unit = 'km'): number {
  const ordered = logs.filter(hasOdometer).sort(byDate);

  if (ordered.length < 2) {
    return 0;
  }

  const driven = km(ordered[ordered.length - 1].odometer) - km(ordered[0].odometer);

  return units.convert(driven, 'length', 'km', unit);
}
