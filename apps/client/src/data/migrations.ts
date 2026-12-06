import type { Db } from './db';

// Sync-ready: UUID text keys, created/updated timestamps and soft deletes on every synced table.
const SYNC_COLUMNS = `
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT`;

const MIGRATIONS: string[] = [
  `
  CREATE TABLE cars (
    id TEXT PRIMARY KEY,
    make TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL,
    nickname TEXT,
    profile_json TEXT NOT NULL,
    archived_at TEXT,${SYNC_COLUMNS}
  );

  CREATE TABLE maintenance_items (
    id TEXT PRIMARY KEY,
    car_id TEXT NOT NULL REFERENCES cars(id),
    service_type TEXT NOT NULL,
    name TEXT,
    interval_km INTEGER,
    interval_months INTEGER,
    soon_km INTEGER NOT NULL,
    soon_days INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    position INTEGER NOT NULL,${SYNC_COLUMNS}
  );

  CREATE TABLE records (
    id TEXT PRIMARY KEY,
    car_id TEXT NOT NULL REFERENCES cars(id),
    kind TEXT NOT NULL CHECK (kind IN ('service', 'fuel', 'charging', 'expense', 'reading')),
    date TEXT NOT NULL,
    odometer_value REAL,
    odometer_unit TEXT,
    amount_minor INTEGER,
    data_json TEXT NOT NULL,${SYNC_COLUMNS}
  );

  CREATE INDEX records_car_date ON records (car_id, date);

  CREATE TABLE service_items (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL REFERENCES records(id),
    maintenance_item_id TEXT NOT NULL REFERENCES maintenance_items(id),${SYNC_COLUMNS}
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE notification_log (
    key TEXT PRIMARY KEY,
    sent_at TEXT NOT NULL
  );
  `,
  `
  -- Device-local only, never synced: this device's copy of every entity it has synced.
  CREATE TABLE sync_entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    hlc TEXT NOT NULL,
    deleted INTEGER NOT NULL,
    doc TEXT NOT NULL
  );

  -- Changes waiting for upload: one row per entity, holding its newest envelope.
  CREATE TABLE outbox (
    entity_id TEXT PRIMARY KEY,
    hlc TEXT NOT NULL,
    envelope TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  `
  -- Timed reminders: a schedule (JSON, see domain/maintenance/schedule.ts) and the last "Done" (local time).
  ALTER TABLE maintenance_items ADD COLUMN schedule_json TEXT;

  ALTER TABLE maintenance_items ADD COLUMN done_at TEXT;
  `,
];

/** Applies the migrations newer than PRAGMA user_version, each in its own transaction. */
export async function migrate(db: Db): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);

  const current = row?.user_version ?? 0;

  for (let version = current; version < MIGRATIONS.length; version++) {
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(MIGRATIONS[version]);

      await tx.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
