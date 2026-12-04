import { z } from 'zod';

import { addMonths, daysBetween } from '../dates';
import { SERVICE_TYPES } from '../enums';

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
  })
  .refine((item) => item.interval_km !== null || item.interval_months !== null, {
    message: 'set an interval in km, in months, or both',
    path: ['interval_km'],
  });

export type MaintenanceItem = z.infer<typeof maintenanceItemSchema>;

export type DueStatus = 'ok' | 'soon' | 'overdue';

/** Where an item's interval counts from: a date and the km reading then, if known. */
export type Anchor = { date: string; km: number | null };

export type DueResult = { status: DueStatus; dueKm: number | null; dueDate: string | null };

const RANK: Record<DueStatus, number> = { ok: 0, soon: 1, overdue: 2 };

const worse = (a: DueStatus, b: DueStatus) => (RANK[a] >= RANK[b] ? a : b);

/** Due when either limit is reached; 'soon' within soon_km or soon_days of it. */
export function computeDue(
  item: Pick<MaintenanceItem, 'interval_km' | 'interval_months' | 'soon_km' | 'soon_days'>,
  anchor: Anchor,
  currentKm: number | null,
  today: string,
): DueResult {
  const dueKm = item.interval_km !== null && anchor.km !== null ? anchor.km + item.interval_km : null;

  const dueDate = item.interval_months !== null ? addMonths(anchor.date, item.interval_months) : null;

  let status: DueStatus = 'ok';

  if (dueKm !== null && currentKm !== null) {
    const left = dueKm - currentKm;

    status = worse(status, left <= 0 ? 'overdue' : left <= item.soon_km ? 'soon' : 'ok');
  }

  if (dueDate !== null) {
    const left = daysBetween(today, dueDate);

    status = worse(status, left <= 0 ? 'overdue' : left <= item.soon_days ? 'soon' : 'ok');
  }

  return { status, dueKm, dueDate };
}

/**
 * The last service; else the purchase (its date, its km or the first reading's); else the
 * day the item was created with the first reading's km.
 */
export function anchorFor(
  lastService: Anchor | null,
  purchase: Anchor | null,
  firstReading: Anchor | null,
  itemCreatedDate: string,
): Anchor {
  if (lastService !== null) {
    return lastService;
  }

  if (purchase !== null) {
    return { date: purchase.date, km: purchase.km ?? firstReading?.km ?? null };
  }

  return { date: itemCreatedDate, km: firstReading?.km ?? null };
}
