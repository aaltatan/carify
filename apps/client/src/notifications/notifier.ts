import {
  cancel,
  isPermissionGranted,
  pending,
  requestPermission,
  Schedule,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { Db } from "../data/db";
import { CarRepository, carName } from "../data/repositories/cars";
import { MaintenanceRepository } from "../data/repositories/maintenance";
import { SettingsRepository } from "../data/repositories/settings";
import { addDays, nowLocal } from "../domain/dates";
import { DEFAULT_PREFS } from "../providers/prefs";
import i18n from "../i18n";
import { type DocDue, type Due, type Notice, type Nudge, type PlanOptions, planNotifications } from "./planner";

export type { Notice };

/** Where a plan is delivered. `schedules` is false where nothing can fire while the app is closed. */
export type Sender = {
  schedules: boolean;
  now(n: Notice): Promise<void>;
  schedule(n: Notice, at: string): Promise<void>;
  cancelAll(): Promise<void>;
};

export type Notifier = { reschedule(): Promise<void> };

const content = (n: Notice) => ({
  title: n.plain ? n.item : i18n.t(n.status === "soon" ? "notifications.soon_title" : "notifications.overdue_title", { item: n.item }),
  body: n.car,
});

// Android needs a numeric id; a stable hash of the key lets a rescheduled notice replace itself.
const idOf = (key: string) => [...key].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

// shortcut: the user agent tells Android from desktop, plugin-os is not a dependency; swap it in if the webview ever hides "Android".
const android = () => navigator.userAgent.includes("Android");

export const tauriSender: Sender = {
  get schedules() {
    return android();
  },
  async now(n) {
    sendNotification({ ...content(n) });
  },
  async schedule(n, at) {
    if (!android()) {
      return;
    }

    sendNotification({ id: idOf(n.key), ...content(n), schedule: Schedule.at(new Date(at), false, true) });
  },
  async cancelAll() {
    if (!android()) {
      return;
    }

    const scheduled = await pending();

    if (scheduled.length > 0) {
      await cancel(scheduled.map((n) => n.id));
    }
  },
};

/** Asks the OS once; "granted" is remembered by the OS, so asking again later is a no-op. */
export async function ensurePermission(): Promise<boolean> {
  return (await isPermissionGranted()) || (await requestPermission()) === "granted";
}

async function collect(db: Db, now: string): Promise<{ dues: Due[]; docs: DocDue[]; options: PlanOptions }> {
  const maintenance = new MaintenanceRepository(db);

  const settings = new SettingsRepository(db);

  const setting = async (key: "notify_time" | "doc_lead_days" | "km_nudge_days") => settings.get(key, String(DEFAULT_PREFS[key]));

  const nudgeDays = Number(await setting("km_nudge_days"));

  const nudges: Nudge[] = [];

  const dues: Due[] = [];

  const docs: DocDue[] = [];

  for (const car of await new CarRepository(db).list()) {
    const name = carName(car.profile);

    const items = await maintenance.dueList(car.id, now.slice(0, 10), now.slice(11));

    // Only a car with km-based items needs fresh km readings to tell when they are due.
    const last = nudgeDays > 0 && items.some((item) => item.interval_km !== null && item.schedule === null) ? await maintenance.latestKm(car.id, "DESC") : null;

    if (last !== null) {
      nudges.push({ id: `${car.id}:km`, item: i18n.t("notifications.km_nudge"), car: name, date: addDays(last.date, nudgeDays) });
    }

    for (const item of items) {
      // Unknown history (a used car's unlogged item) has no due point to notify about.
      if (item.status === "unknown") {
        continue;
      }

      dues.push({
        id: item.id,
        item: item.name || i18n.t(`service_type.${item.service_type}`),
        car: name,
        status: item.status,
        dueKm: item.dueKm,
        dueDate: item.dueDate,
        estimatedDate: item.estimatedDate,
        soonDays: item.soon_days,
        // shortcut: only the next MAX_UPCOMING times are handed to Android, so a daily reminder pauses after two weeks with the app closed; use the plugin's repeating schedule if that matters.
        upcoming: item.upcoming,
      });
    }

    const paperwork = car.profile.insurance_and_registration;

    if (paperwork?.insurance_expiry_date) {
      docs.push({
        id: `${car.id}:insurance`,
        item: i18n.t("notifications.insurance"),
        car: name,
        date: paperwork.insurance_expiry_date,
      });
    }

    if (paperwork?.registration_expiry_date) {
      docs.push({
        id: `${car.id}:registration`,
        item: i18n.t("notifications.registration"),
        car: name,
        date: paperwork.registration_expiry_date,
      });
    }
  }

  return {
    dues,
    docs,
    options: { time: await setting("notify_time"), docLeadDays: Number(await setting("doc_lead_days")), nudges },
  };
}

/** Recomputes every car's reminders: shows what is due, schedules the future ones. Runs one at a time. */
export function createNotifier(app: { db: Db; sender: Sender; now?: () => string }): Notifier {
  const { db, sender } = app;

  const clock = app.now ?? (() => nowLocal());

  let running: Promise<void> = Promise.resolve();

  const log = (key: string, at: string) =>
    db.runAsync(
      "INSERT INTO notification_log (key, sent_at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET sent_at = excluded.sent_at",
      [key, at],
    );

  async function run() {
    const now = clock();

    const { dues, docs, options } = await collect(db, now);

    const rows = await db.getAllAsync<{ key: string; sent_at: string }>("SELECT key, sent_at FROM notification_log", []);

    const plan = planNotifications(dues, docs, new Map(rows.map((r) => [r.key, r.sent_at])), now, options);

    await sender.cancelAll();

    if (sender.schedules) {
      for (const { notice, at } of plan.scheduled) {
        await sender.schedule(notice, at);

        await log(notice.key, at);
      }
    }

    for (const notice of plan.now) {
      await sender.now(notice);

      await log(notice.key, now);
    }
  }

  return {
    reschedule() {
      const next = running.then(run);

      running = next.catch(() => undefined);

      return next;
    },
  };
}
