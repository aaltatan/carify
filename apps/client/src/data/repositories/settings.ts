import { type Db, nowIso } from '../db';

export type SettingKey =
  | 'language'
  | 'currency'
  | 'unit.length'
  | 'unit.volume'
  | 'unit.pressure'
  | 'unit.temperature'
  | 'unit.fuel_efficiency'
  | 'soon_km'
  | 'soon_days'
  // Device-local, never synced: each device notifies on its own.
  | 'notify_time'
  | 'doc_lead_days'
  | 'km_nudge_days';

export class SettingsRepository {
  constructor(private readonly db: Db) {}

  async get(key: SettingKey, fallback: string): Promise<string> {
    const row = await this.db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);

    return row?.value ?? fallback;
  }

  async set(key: SettingKey, value: string): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [key, value, nowIso()],
    );
  }
}
