import { z } from 'zod';

import { addDays, addMonths, daysBetween } from '../dates';
import { SERVICE_TYPES } from '../enums';
import { scheduleSchema } from './schedule';

export const DEFAULT_SOON_KM = 1000;

export const DEFAULT_SOON_DAYS = 30;

const interval = z.number().int().positive().nullable();

export const maintenanceItemSchema = z
  .object({
    id: z.string(),
    car_id: z.string(),
    service_type: z.enum(SERVICE_TYPES),
    name: z.string().optional(),
    interval_km: interval,
    interval_months: interval,
    soon_km: z.number().int().nonnegative().default(DEFAULT_SOON_KM),
    soon_days: z.number().int().nonnegative().default(DEFAULT_SOON_DAYS),
    enabled: z.boolean().default(true),
    /** A timed reminder: the item is due at each of its times until confirmed, and the intervals are not used. */
    schedule: scheduleSchema.nullable().default(null),
    /** When a timed reminder was last confirmed, local 'YYYY-MM-DDTHH:mm'. */
    done_at: z.string().nullable().default(null),
  })
  .refine((item) => item.interval_km !== null || item.interval_months !== null || item.schedule !== null, {
    message: 'set an interval in km, in months, or both, or a schedule',
    path: ['interval_km'],
  });

export type MaintenanceItem = z.infer<typeof maintenanceItemSchema>;

/** 'unknown': a used car's item with no logged service, so there is nothing to count from. */
export type DueStatus = 'ok' | 'soon' | 'overdue' | 'unknown';

type KnownStatus = Exclude<DueStatus, 'unknown'>;

export const isDue = (status: DueStatus): status is 'soon' | 'overdue' => status === 'soon' || status === 'overdue';

/** Where an item's interval counts from: a date and the km reading then, if known. */
export type Anchor = { date: string; km: number | null };

/**
 * `upcoming`: a timed reminder's next times ('YYYY-MM-DDTHH:mm'); absent for interval items.
 * `estimatedDate`: the day the km due point is likely reached at the recent driving rate.
 */
export type DueResult = {
  status: DueStatus;
  dueKm: number | null;
  dueDate: string | null;
  upcoming?: string[];
  estimatedDate?: string;
};

const RANK: Record<KnownStatus, number> = { ok: 0, soon: 1, overdue: 2 };

const worse = (a: KnownStatus, b: KnownStatus) => (RANK[a] >= RANK[b] ? a : b);

/** Readings closer together than this say too little about how much the car is driven. */
const MIN_SPAN_DAYS = 14;

const RECENT_DAYS = 90;

function rate(readings: readonly { date: string; km: number }[]): number | null {
  if (readings.length < 2) {
    return null;
  }

  const sorted = [...readings].sort((a, b) => a.date.localeCompare(b.date));

  const first = sorted[0];

  const last = sorted[sorted.length - 1];

  const days = daysBetween(first.date, last.date);

  if (days < MIN_SPAN_DAYS || last.km <= first.km) {
    return null;
  }

  return (last.km - first.km) / days;
}

/**
 * km driven per day: from the readings of the last 90 days when they span two weeks or more,
 * else from all of them; null when there is not enough to tell (or the km went down).
 */
export function kmPerDay(readings: readonly { date: string; km: number }[], today: string): number | null {
  const since = addDays(today, -RECENT_DAYS);

  return rate(readings.filter((r) => r.date >= since)) ?? rate(readings);
}

/** Due when either limit is reached; 'soon' within soon_km or soon_days of it. `perDay` gives an estimated date for the km. */
export function computeDue(
  item: Pick<MaintenanceItem, 'interval_km' | 'interval_months' | 'soon_km' | 'soon_days'>,
  anchor: Anchor,
  currentKm: number | null,
  today: string,
  perDay: number | null = null,
): DueResult {
  const dueKm = item.interval_km !== null && anchor.km !== null ? anchor.km + item.interval_km : null;

  const dueDate = item.interval_months !== null ? addMonths(anchor.date, item.interval_months) : null;

  let status: KnownStatus = 'ok';

  if (dueKm !== null && currentKm !== null) {
    const left = dueKm - currentKm;

    status = worse(status, left <= 0 ? 'overdue' : left <= item.soon_km ? 'soon' : 'ok');
  }

  if (dueDate !== null) {
    const left = daysBetween(today, dueDate);

    status = worse(status, left <= 0 ? 'overdue' : left <= item.soon_days ? 'soon' : 'ok');
  }

  const left = dueKm === null || currentKm === null ? 0 : dueKm - currentKm;

  if (left > 0 && perDay !== null) {
    return { status, dueKm, dueDate, estimatedDate: addDays(today, Math.ceil(left / perDay)) };
  }

  return { status, dueKm, dueDate };
}

/**
 * The last service; else the purchase (its date, its km or the first reading's); else the
 * day the item was created with the first reading's km. A car bought used has an unknown
 * history, so without a logged service there is no anchor (null).
 */
export function anchorFor(
  lastService: Anchor | null,
  purchase: Anchor | null,
  firstReading: Anchor | null,
  itemCreatedDate: string,
  used = false,
): Anchor | null {
  if (lastService !== null) {
    return lastService;
  }

  if (used) {
    return null;
  }

  if (purchase !== null) {
    return { date: purchase.date, km: purchase.km ?? firstReading?.km ?? null };
  }

  return { date: itemCreatedDate, km: firstReading?.km ?? null };
}
