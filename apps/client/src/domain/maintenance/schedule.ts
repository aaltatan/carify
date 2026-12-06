import { z } from 'zod';

import { addDays, addMonths, daysBetween, weekdayOf } from '../dates';
import { calendarDate } from '../schemas/common';

export const SCHEDULE_UNITS = ['day', 'week', 'month'] as const;

export type ScheduleUnit = (typeof SCHEDULE_UNITS)[number];

/** A reminder on fixed calendar days at a set local time: every N days, weeks or months from a start day. */
export const scheduleSchema = z
  .object({
    unit: z.enum(SCHEDULE_UNITS),
    every: z.number().int().positive(),
    from: calendarDate,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm'),
    /** 0 = Sunday. Used by 'week' only. */
    weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  })
  .refine((s) => s.unit !== 'week' || (s.weekdays?.length ?? 0) > 0, {
    message: 'pick at least one weekday',
    path: ['weekdays'],
  });

export type Schedule = z.infer<typeof scheduleSchema>;

/** How many of the next reminders are handed to the OS, and how far ahead. */
export const MAX_UPCOMING = 14;

const HORIZON_DAYS = 90;

// Far enough to find the next day of any sensible schedule (every 120 months).
const MAX_AHEAD_DAYS = 3700;

/** Whether the schedule has a reminder on that day. */
export function fallsOn(schedule: Schedule, day: string): boolean {
  const days = daysBetween(schedule.from, day);

  if (days < 0) {
    return false;
  }

  if (schedule.unit === 'day') {
    return days % schedule.every === 0;
  }

  if (schedule.unit === 'week') {
    // Weeks start on Sunday and are counted from the start day's week.
    const week = Math.floor((days + weekdayOf(schedule.from)) / 7);

    return week % schedule.every === 0 && (schedule.weekdays ?? []).includes(weekdayOf(day));
  }

  const [fromYear, fromMonth] = schedule.from.split('-').map(Number);

  const [year, month] = day.split('-').map(Number);

  const months = (year - fromYear) * 12 + (month - fromMonth);

  // addMonths clamps, so a schedule started on the 31st falls on the last day of shorter months.
  return months % schedule.every === 0 && addMonths(schedule.from, months) === day;
}

export type ScheduleDue = { status: 'ok' | 'overdue'; dueKm: null; dueDate: string | null; upcoming: string[] };

/**
 * Due ('overdue') from a reminder's time until it is confirmed: `since` is the later of the last
 * "Done" and the item's creation, `now` the local time, both 'YYYY-MM-DDTHH:mm'. `dueDate` is the
 * pending reminder's day, else the next one's. `upcoming` are the next reminder times.
 */
export function scheduleDue(schedule: Schedule, since: string, now: string): ScheduleDue {
  const at = (day: string) => `${day}T${schedule.time}`;

  const today = now.slice(0, 10);

  const floor = since.slice(0, 10) > schedule.from ? since.slice(0, 10) : schedule.from;

  let pending: string | null = null;

  for (let day = today; day >= floor; day = addDays(day, -1)) {
    if (fallsOn(schedule, day) && at(day) <= now && at(day) > since) {
      pending = day;

      break;
    }
  }

  const upcoming: string[] = [];

  let next: string | null = null;

  for (let i = 0, day = today; i <= MAX_AHEAD_DAYS; i++, day = addDays(day, 1)) {
    if (i > HORIZON_DAYS && next !== null) {
      break;
    }

    if (!fallsOn(schedule, day) || at(day) <= now) {
      continue;
    }

    next ??= day;

    if (i <= HORIZON_DAYS && upcoming.length < MAX_UPCOMING) {
      upcoming.push(at(day));
    }
  }

  return { status: pending === null ? 'ok' : 'overdue', dueKm: null, dueDate: pending ?? next, upcoming };
}
