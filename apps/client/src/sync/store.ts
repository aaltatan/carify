import { z } from "zod";
import { type Db, newId, nowIso } from "../data/db";
import { RECORD_SCHEMAS } from "../data/repositories/records";
import { type Entry, LocalEditRaced, type Row, type Store, type SyncState } from "./engine";
import { Envelope, knownFields, toEnvelope } from "./files";
import type { EntityType } from "./merge";

/**
 * Synced field ↔ column, per table. Only these columns ever reach a payload, so device-local data
 * can't leak into sync.
 */
export const COLUMNS = {
  car: {
    table: "cars",
    map: {
      make: "make",
      model: "model",
      year: "year",
      nickname: "nickname",
      profileJson: "profile_json",
      archivedAt: "archived_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
    },
  },
  maintenanceItem: {
    table: "maintenance_items",
    map: {
      carId: "car_id",
      serviceType: "service_type",
      name: "name",
      intervalKm: "interval_km",
      intervalMonths: "interval_months",
      soonKm: "soon_km",
      soonDays: "soon_days",
      enabled: "enabled",
      scheduleJson: "schedule_json",
      doneAt: "done_at",
      position: "position",
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
    },
  },
  record: {
    table: "records",
    map: {
      carId: "car_id",
      kind: "kind",
      date: "date",
      odometerValue: "odometer_value",
      odometerUnit: "odometer_unit",
      amountMinor: "amount_minor",
      dataJson: "data_json",
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
    },
  },
  serviceItem: {
    table: "service_items",
    map: {
      serviceId: "service_id",
      maintenanceItemId: "maintenance_item_id",
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
    },
  },
} as const;

/** The settings keys that sync; `language` and every other key stay on this device. */
export const SYNCED_SETTINGS = [
  "currency",
  "unit.length",
  "unit.volume",
  "unit.pressure",
  "unit.temperature",
  "unit.fuel_efficiency",
  "soon_km",
  "soon_days",
] as const;

/** The synced settings are one entity with a fixed id, so every device merges into the same one. */
const SETTINGS_ID = "settings";

/** Likewise one keyring per account (the wrapped encryption key). */
const KEYRING_ID = "keyring";

const BOOLEAN_FIELDS = new Set(["enabled"]);

type TableType = keyof typeof COLUMNS;

const TABLE_TYPES = Object.keys(COLUMNS) as TableType[];

const Cell = z.union([z.string(), z.number(), z.null()]);

const TableRow = z.object({ id: z.string() }).catchall(Cell);

const Value = z.object({ value: z.string() });

const Setting = z.object({ key: z.string(), value: z.string() });

const Doc = z.object({ fields: z.record(z.string(), z.unknown()), clocks: z.record(z.string(), z.string()) });

const EntityRow = z.object({ id: z.string(), type: z.string(), doc: z.string() });

const SavedState = z
  .object({
    started: z.boolean(),
    nextSeq: z.number().int().positive(),
    read: z.record(z.string(), z.number()),
    lastStatusAt: z.number(),
    lastSnapshotAt: z.number(),
  })
  .partial();

const Outboxed = z.object({ envelope: z.string() });

const DEFAULT_STATE: SyncState = { started: false, nextSeq: 1, read: {}, lastStatusAt: 0, lastSnapshotAt: 0 };

const SETTINGS_IN = SYNCED_SETTINGS.map(() => "?").join(", ");

export async function readKey(db: Db, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<unknown>("SELECT value FROM sync_state WHERE key = ?", [key]);

  return row === null ? null : Value.parse(row).value;
}

export async function writeKey(db: Db, key: string, value: string) {
  await db.runAsync(
    "INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value],
  );
}

/** The keyring as this device has it (null: encryption is off). */
export function readKeyring(db: Db): Promise<string | null> {
  return readKey(db, "keyring");
}

/** Turning encryption on: the next sync round picks it up as a local change. */
export async function saveKeyring(db: Db, keyring: string) {
  await writeKey(db, "keyring", keyring);
}

/** This install's id, made on first use (a reinstall is a new device). */
export async function deviceId(db: Db): Promise<string> {
  const existing = await readKey(db, "device_id");

  if (existing) {
    return existing;
  }

  const id = newId();

  await writeKey(db, "device_id", id);

  return id;
}

/** The newest stamp this device holds, so a restarted clock never issues an older one. */
export async function newestHlc(db: Db): Promise<string | null> {
  const row = await db.getFirstAsync<unknown>("SELECT MAX(hlc) AS hlc FROM sync_entities", []);

  return z.object({ hlc: z.string().nullable() }).parse(row).hlc;
}

/** A table row as the sync fields it holds (the shape `rows()` reports). */
function rowFields(type: TableType, raw: unknown): { id: string; fields: Record<string, unknown> } {
  const row = TableRow.parse(raw);

  const fields: Record<string, unknown> = {};

  for (const [field, column] of Object.entries(COLUMNS[type].map)) {
    fields[field] = BOOLEAN_FIELDS.has(field) ? row[column] === 1 : row[column];
  }

  return { id: row.id, fields };
}

/** Throws if the row was edited after this round recorded local changes: writing over it would lose the edit. */
async function checkUnrecorded(db: Db, type: TableType, id: string) {
  const raw = await db.getFirstAsync<unknown>(`SELECT * FROM ${COLUMNS[type].table} WHERE id = ?`, [id]);

  const stored = await db.getFirstAsync<unknown>("SELECT id, type, doc FROM sync_entities WHERE id = ?", [id]);

  if (raw === null && stored === null) {
    return;
  }

  const doc = stored === null ? null : Doc.parse(JSON.parse(EntityRow.parse(stored).doc));

  const current = raw === null ? null : rowFields(type, raw).fields;

  const edited =
    !doc ||
    !current ||
    Object.keys(COLUMNS[type].map).some((f) => JSON.stringify(current[f]) !== JSON.stringify(doc.fields[f] ?? null));

  if (edited) {
    throw new LocalEditRaced();
  }
}

async function writeRow(db: Db, type: TableType, id: string, fields: Record<string, unknown>) {
  const { table, map } = COLUMNS[type];

  const entries = Object.entries(map);

  const columns = ["id", ...entries.map(([, c]) => c)];

  const values = [
    id,
    ...entries.map(([f]) => (BOOLEAN_FIELDS.has(f) ? Number(fields[f] === true) : Cell.parse(fields[f] ?? null))),
  ];

  const updates = columns
    .slice(1)
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");

  await db.runAsync(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
     ON CONFLICT(id) DO UPDATE SET ${updates}`,
    values,
  );
}

async function writeFields(db: Db, type: EntityType, id: string, fields: Record<string, unknown>) {
  if (type === "keyring") {
    if (typeof fields.keyring === "string") {
      await saveKeyring(db, fields.keyring);
    }

    return;
  }

  if (type !== "settings") {
    await writeRow(db, type, id, fields);

    return;
  }

  for (const key of SYNCED_SETTINGS) {
    const value = fields[key];

    if (typeof value === "string") {
      await db.runAsync(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, value, nowIso()],
      );
    }
  }
}

const pick = <T>(fields: Record<string, T>, keys: string[]): Record<string, T> =>
  Object.fromEntries(Object.entries(fields).filter(([k]) => keys.includes(k)));

async function writeEntity(db: Db, envelope: Envelope, doc: unknown) {
  await db.runAsync("INSERT OR REPLACE INTO sync_entities (id, type, hlc, deleted, doc) VALUES (?, ?, ?, ?, ?)", [
    envelope.id,
    envelope.type,
    envelope.hlc,
    Number(envelope.deleted),
    JSON.stringify(doc),
  ]);
}

export function createSqliteStore(db: Db): Store {
  return {
    async rows() {
      const rows = new Map<string, Row>();

      for (const type of TABLE_TYPES) {
        for (const raw of await db.getAllAsync<unknown>(`SELECT * FROM ${COLUMNS[type].table}`, [])) {
          const { id, fields } = rowFields(type, raw);

          rows.set(id, { type, fields });
        }
      }

      const settings = await db.getAllAsync<unknown>(`SELECT key, value FROM settings WHERE key IN (${SETTINGS_IN})`, [
        ...SYNCED_SETTINGS,
      ]);

      if (settings.length > 0) {
        const fields = Object.fromEntries(settings.map((s) => Setting.parse(s)).map((s) => [s.key, s.value]));

        rows.set(SETTINGS_ID, { type: "settings", fields });
      }

      const keyring = await readKeyring(db);

      if (keyring) {
        rows.set(KEYRING_ID, { type: "keyring", fields: { keyring } });
      }

      return rows;
    },

    async entries() {
      const entries = new Map<string, Entry>();

      for (const raw of await db.getAllAsync<unknown>("SELECT id, type, doc FROM sync_entities", [])) {
        const row = EntityRow.parse(raw);

        entries.set(row.id, { type: row.type as EntityType, doc: Doc.parse(JSON.parse(row.doc)) });
      }

      return entries;
    },

    async saveLocal(changes) {
      await db.withTransactionAsync(async (tx) => {
        for (const { id, envelope, doc } of changes) {
          await tx.runAsync(
            `INSERT INTO outbox (entity_id, hlc, envelope, created_at) VALUES (?, ?, ?, ?)
             ON CONFLICT(entity_id) DO UPDATE SET hlc = excluded.hlc, envelope = excluded.envelope`,
            [id, envelope.hlc, JSON.stringify(envelope), Date.now()],
          );

          await writeEntity(tx, envelope, doc);
        }
      });
    },

    async applyRemote(changes) {
      await db.withTransactionAsync(async (tx) => {
        for (const change of changes) {
          const { id, type } = change;

          // A kind from a newer version would fail the CHECK and stall every sync. Skipped whole, like an
          // unknown type: an entity copy without its row would read as a local delete and send a tombstone.
          if (type === "record" && !Object.hasOwn(RECORD_SCHEMAS, String(change.doc.fields.kind))) {
            continue;
          }

          // Keys from a newer version leave with their clocks: a field kept would read as removed in the next
          // scan, and a clock kept alone means "removed" to merge, which would delete the key elsewhere.
          const known = type === "settings" ? [...SYNCED_SETTINGS, "deleted"] : knownFields(type);

          const doc = { fields: pick(change.doc.fields, known), clocks: pick(change.doc.clocks, known) };

          const envelope = toEnvelope(id, type, doc);

          const { deleted, ...fields } = doc.fields;

          // Tables first, entity copy second. A tombstone (`deleted`) leaves the tables alone: Carify
          // deletes softly through `deletedAt`, and rows are never removed on apply.
          if (!deleted) {
            if (type !== "settings" && type !== "keyring") {
              await checkUnrecorded(tx, type, id);
            }

            await writeFields(tx, type, id, fields);
          }

          await writeEntity(tx, envelope, doc);

          // A pending upload of this entity now carries the merged version.
          await tx.runAsync("UPDATE outbox SET hlc = ?, envelope = ? WHERE entity_id = ?", [
            envelope.hlc,
            JSON.stringify(envelope),
            id,
          ]);
        }
      });
    },

    async outbox() {
      const rows = await db.getAllAsync<unknown>("SELECT envelope FROM outbox ORDER BY created_at, rowid", []);

      return rows.map((r) => Envelope.parse(JSON.parse(Outboxed.parse(r).envelope)));
    },

    async sent(envelopes) {
      await db.withTransactionAsync(async (tx) => {
        for (const e of envelopes) {
          await tx.runAsync("DELETE FROM outbox WHERE entity_id = ? AND hlc = ?", [e.id, e.hlc]);
        }
      });
    },

    async state() {
      const raw = await readKey(db, "state");

      // A fresh `read`: pull mutates it, and a shared default would leak into the next fresh state.
      return { ...DEFAULT_STATE, read: {}, ...(raw ? SavedState.parse(JSON.parse(raw)) : {}) };
    },

    async saveState(state) {
      await writeKey(db, "state", JSON.stringify(state));
    },
  };
}

/** Forgets what this device knows about the cloud copy (signing in to another account): its sync starts afresh. */
export async function resetSyncState(db: Db): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.execAsync("DELETE FROM sync_state WHERE key IN ('state', 'keyring')");

    await tx.execAsync("DELETE FROM outbox");

    await tx.execAsync("DELETE FROM sync_entities");
  });
}
