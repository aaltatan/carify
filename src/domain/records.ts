import type { FuelLog } from './schemas/records';
import { type Quantity, units } from './units';

type WithOdometer = FuelLog & { odometer: Quantity };

const hasOdometer = (log: FuelLog): log is WithOdometer => log.odometer !== undefined;

const byDate = (a: FuelLog, b: FuelLog) => a.date.localeCompare(b.date);

const km = (q: Quantity) => units.convert(q.value, 'length', q.unit, 'km');

/**
 * Average efficiency between consecutive full-tank refuellings: only then does the added
 * volume cover the distance driven since the previous one.
 */
export function averageFuelEfficiency(logs: FuelLog[], unit = 'km/L'): Quantity | null {
  const ordered = logs.filter(hasOdometer).filter((log) => log.is_full_tank).sort(byDate);

  let distance = 0;

  let volume = 0;

  for (let i = 1; i < ordered.length; i++) {
    const driven = km(ordered[i].odometer) - km(ordered[i - 1].odometer);

    if (driven <= 0) {
      continue;
    }

    distance += driven;

    volume += units.convert(ordered[i].volume.value, 'volume', ordered[i].volume.unit, 'l');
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
