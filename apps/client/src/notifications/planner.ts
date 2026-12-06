import { addDays } from '../domain/dates';
import { type DueResult, isDue } from '../domain/maintenance/due';

export const NOTIFY_TIME = 'T09:00';

export const DOC_LEAD_DAYS = 30;

/** A maintenance item's due state, with display strings already translated. */
export type Due = DueResult & { id: string; item: string; car: string; soonDays: number };

/** An insurance or registration expiry date. */
export type DocDue = { id: string; item: string; car: string; date: string };

export type Notice = { key: string; status: 'soon' | 'overdue'; item: string; car: string };

export type Plan = { now: Notice[]; scheduled: { notice: Notice; at: string }[] };

/** Includes the due point, so after a service (a new due point) the item can notify again. */
export function noticeKey(due: Pick<Due, 'id' | 'dueDate' | 'dueKm'>, status: Notice['status']): string {
  return `${due.id}:${status}:${due.dueDate ?? ''}:${due.dueKm ?? ''}`;
}

/**
 * Decides what to show now and what to schedule. `log` maps a notice key to the local time
 * ('YYYY-MM-DDTHH:mm') it was shown or is scheduled for; a key counts as delivered only once
 * that time has passed, so cancelling and rescheduling never drops a pending reminder.
 */
export function planNotifications(dues: Due[], docs: DocDue[], log: ReadonlyMap<string, string>, now: string): Plan {
  const plan: Plan = { now: [], scheduled: [] };

  const today = now.slice(0, 10);

  const delivered = (key: string) => {
    const at = log.get(key);

    return at !== undefined && at <= now;
  };

  const shownNow = new Set<string>();

  const notice = (d: Pick<Due, 'id' | 'dueDate' | 'dueKm' | 'item' | 'car'>, status: Notice['status']): Notice => ({
    key: noticeKey(d, status),
    status,
    item: d.item,
    car: d.car,
  });

  const schedule = (n: Notice, day: string, at = `${day}${NOTIFY_TIME}`) => {
    if (at > now && !shownNow.has(n.key)) {
      plan.scheduled.push({ notice: n, at });
    }
  };

  const showNow = (n: Notice) => {
    shownNow.add(n.key);

    if (!delivered(n.key)) {
      plan.now.push(n);
    }
  };

  for (const due of dues) {
    if (isDue(due.status)) {
      showNow(notice(due, due.status));
    }

    // A timed reminder: one notice per coming time, at that time, and no "soon".
    if (due.upcoming !== undefined) {
      for (const at of due.upcoming) {
        schedule(notice({ ...due, dueDate: at.slice(0, 10) }, 'overdue'), at.slice(0, 10), at);
      }

      continue;
    }

    // A km due point's estimated date can bring "soon" forward, but never makes anything overdue.
    const soonOn = [due.dueDate, due.estimatedDate ?? null]
      .filter((day): day is string => day !== null)
      .map((day) => addDays(day, -due.soonDays))
      .sort()[0];

    if (soonOn !== undefined) {
      schedule(notice(due, 'soon'), soonOn);
    }

    if (due.dueDate !== null) {
      schedule(notice(due, 'overdue'), due.dueDate);
    }
  }

  for (const doc of docs) {
    const d = { id: doc.id, dueDate: doc.date, dueKm: null, item: doc.item, car: doc.car };

    if (doc.date <= today) {
      showNow(notice(d, 'overdue'));

      continue;
    }

    const remindOn = addDays(doc.date, -DOC_LEAD_DAYS);

    if (remindOn <= today) {
      showNow(notice(d, 'soon'));
    } else {
      schedule(notice(d, 'soon'), remindOn);
    }

    schedule(notice(d, 'overdue'), doc.date);
  }

  return plan;
}
