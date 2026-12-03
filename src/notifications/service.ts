import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { CarRepository, carName } from '../data/repositories/cars';
import { MaintenanceRepository } from '../data/repositories/maintenance';
import type { Db } from '../data/db';
import { type DocDue, type Due, type Notice, planNotifications } from './planner';

export const CHANNEL_ID = 'maintenance';

// expo-notifications cannot schedule or cancel in a browser, so the web build has no reminders.
const supported = () => Platform.OS !== 'web';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Facade over expo-notifications: the planner decides, this applies the plan and logs it. */
export class NotificationService {
  constructor(
    private readonly db: Db,
    private readonly t: Translate,
  ) {}

  async setup(): Promise<boolean> {
    if (!supported()) {
      return false;
    }

    // Expo Go's Android build can throw here; reminders then use the default channel instead.
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: this.t('notifications.channel'),
        // eslint-disable-next-line import/namespace -- exported at runtime through a nested export *
        importance: Notifications.AndroidImportance.DEFAULT,
      });

      this.channelId = CHANNEL_ID;
    } catch (error) {
      console.warn('reminder channel not created, using the default channel', error);
    }

    const { granted } = await Notifications.requestPermissionsAsync();

    return granted;
  }

  private running: Promise<void> = Promise.resolve();

  private channelId: string | undefined;

  /**
   * Recomputes every car's reminders: shows what is due now, reschedules every future one.
   * Calls run one after another, so two at once cannot both show the same notice.
   */
  reconcile(now: string): Promise<void> {
    if (!supported()) {
      return Promise.resolve();
    }

    const run = this.running.then(() => this.reconcileNow(now));

    this.running = run.catch(() => undefined);

    return run;
  }

  private async reconcileNow(now: string): Promise<void> {
    const today = now.slice(0, 10);

    const { dues, docs } = await this.collect(today);

    const rows = await this.db.getAllAsync<{ key: string; sent_at: string }>('SELECT key, sent_at FROM notification_log', []);

    const plan = planNotifications(dues, docs, new Map(rows.map((r) => [r.key, r.sent_at])), now);

    await Notifications.cancelAllScheduledNotificationsAsync();

    for (const { notice, at } of plan.scheduled) {
      const [date, time] = at.split('T');

      const [y, m, d] = date.split('-').map(Number);

      const [hh, mm] = time.split(':').map(Number);

      await Notifications.scheduleNotificationAsync({
        content: this.content(notice),
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, hh, mm), channelId: this.channelId },
      });

      await this.log(notice.key, at);
    }

    for (const notice of plan.now) {
      await Notifications.scheduleNotificationAsync({ content: this.content(notice), trigger: null });

      await this.log(notice.key, now);
    }
  }

  private content(notice: Notice) {
    const key = notice.status === 'soon' ? 'notifications.soon_title' : 'notifications.overdue_title';

    return { title: this.t(key, { item: notice.item }), body: notice.car };
  }

  private async log(key: string, at: string): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO notification_log (key, sent_at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET sent_at = excluded.sent_at',
      [key, at],
    );
  }

  private async collect(today: string): Promise<{ dues: Due[]; docs: DocDue[] }> {
    const maintenance = new MaintenanceRepository(this.db);

    const dues: Due[] = [];

    const docs: DocDue[] = [];

    for (const car of await new CarRepository(this.db).list()) {
      const name = carName(car.profile);

      for (const item of await maintenance.dueList(car.id, today)) {
        dues.push({
          id: item.id,
          item: item.name || this.t(`service_type.${item.service_type}`),
          car: name,
          status: item.status,
          dueKm: item.dueKm,
          dueDate: item.dueDate,
          soonDays: item.soon_days,
        });
      }

      const paperwork = car.profile.insurance_and_registration;

      if (paperwork?.insurance_expiry_date) {
        docs.push({ id: `${car.id}:insurance`, item: this.t('notifications.insurance'), car: name, date: paperwork.insurance_expiry_date });
      }

      if (paperwork?.registration_expiry_date) {
        docs.push({
          id: `${car.id}:registration`,
          item: this.t('notifications.registration'),
          car: name,
          date: paperwork.registration_expiry_date,
        });
      }
    }

    return { dues, docs };
  }
}
