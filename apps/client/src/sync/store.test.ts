import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../data/db";
import { migrate } from "../data/migrations";
import { CarRepository } from "../data/repositories/cars";
import { MaintenanceRepository } from "../data/repositories/maintenance";
import { RecordRepository } from "../data/repositories/records";
import { SettingsRepository } from "../data/repositories/settings";
import { openTestDb } from "../data/testDb";
import { createClock } from "../lib/hlc";
import { createEngine, type Store } from "./engine";
import { fromEnvelope, toEnvelope } from "./files";
import { merge, type Doc, type EntityType } from "./merge";
import {
  COLUMNS,
  createSqliteStore,
  deviceId,
  readKeyring,
  resetSyncState,
  saveKeyring,
  SYNCED_SETTINGS,
} from "./store";
import { memoryTransport } from "./transport/transport";

let db: Db;

let store: Store;

beforeEach(async () => {
  db = await openTestDb();

  await migrate(db);

  store = createSqliteStore(db);
});

const T = "2026-01-01T00:00:00.000Z";

const car = (deletedAt: string | null) => ({
  make: "Toyota",
  model: "Corolla",
  year: 2015,
  nickname: null,
  profileJson: '{"make":"Toyota","model":"Corolla","year":2015}',
  archivedAt: null,
  createdAt: T,
  updatedAt: T,
  deletedAt,
  deleted: false,
});

const record = {
  carId: "car-1",
  kind: "reading",
  date: "2026-01-01",
  odometerValue: 50000,
  odometerUnit: "km",
  amountMinor: null,
  dataJson: '{"date":"2026-01-01","odometer":{"value":50000,"unit":"km"}}',
  createdAt: T,
  updatedAt: T,
  deletedAt: null,
  deleted: false,
};

const clocksFor = (fields: Record<string, unknown>, hlc: string) =>
  Object.fromEntries(Object.keys(fields).map((k) => [k, hlc]));

const applied = (id: string, type: EntityType, fields: Record<string, unknown>, hlc: string) => ({
  id,
  type,
  doc: { fields, clocks: clocksFor(fields, hlc) } satisfies Doc,
  conflict: null,
});

/** One local scan, as the engine runs it at the start of every round. */
const scan = () =>
  createEngine({
    transport: memoryTransport(),
    store,
    clock: createClock("me", () => 1_000),
    deviceId: "me",
    deviceName: "me",
    platform: "test",
  }).recordLocalChanges();

describe("sqlite store", () => {
  it("keeps settings keys from a newer version out of the entity copy, so no scan removes them", async () => {
    const fields = { currency: "EUR", fuel_price: "2.1", deleted: false };

    await store.applyRemote([applied("settings", "settings", fields, "1")]);

    const entry = (await store.entries()).get("settings");

    expect(entry?.doc.fields).toEqual({ currency: "EUR", deleted: false });

    expect(entry?.doc.clocks.fuel_price).toBeUndefined();

    await scan();

    expect(await store.outbox()).toEqual([]);
  });

  it("a newer-version car field is dropped with its clock", async () => {
    await store.applyRemote([applied("car-1", "car", { ...car(null), color: "red" }, "1")]);

    const entry = (await store.entries()).get("car-1");

    expect(entry?.doc.fields.color).toBeUndefined();

    expect(entry?.doc.clocks.color).toBeUndefined();

    await scan();

    expect(await store.outbox()).toEqual([]);
  });

  it("an envelope built from our stored settings does not remove a newer key elsewhere", async () => {
    const newer = applied("settings", "settings", { currency: "EUR", fuel_price: "2.1", deleted: false }, "1");

    await store.applyRemote([newer]);

    const ours = (await store.entries()).get("settings")?.doc;

    expect(ours).toBeDefined();

    // A third device gets our copy before the original writer's envelope.
    const third = { fields: { currency: "USD", deleted: false }, clocks: { currency: "0", deleted: "0" } };

    const afterOurs = merge("settings", third, ours!).doc;

    expect(merge("settings", afterOurs, newer.doc).doc.fields.fuel_price).toBe("2.1");
  });

  it("skips a record of an unknown kind and still applies the rest of the batch", async () => {
    await store.applyRemote([
      applied("toll-1", "record", { ...record, kind: "toll" }, "1"),
      applied("car-1", "car", car(null), "1"),
    ]);

    expect(await new CarRepository(db).get("car-1")).not.toBeNull();

    expect(await db.getFirstAsync("SELECT id FROM records WHERE id = ?", ["toll-1"])).toBeNull();

    expect((await store.entries()).has("toll-1")).toBe(false);

    await scan();

    expect(await store.outbox()).toEqual([]);
  });

  it("rows() never contains device-local data", async () => {
    const settings = new SettingsRepository(db);

    await settings.set("language", "ar");

    for (const key of SYNCED_SETTINGS) {
      await settings.set(key, `v-${key}`);
    }

    await db.runAsync("INSERT INTO notification_log (key, sent_at) VALUES (?, ?)", ["due:x", T]);

    const created = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

    const [oil] = await new MaintenanceRepository(db).list(created.id);

    await new RecordRepository(db).addService(
      created.id,
      { date: "2026-01-01", service_type: "oil_change", odometer: { value: 50000, unit: "km" } },
      [oil.id],
    );

    const rows = await store.rows();

    expect(Object.keys(rows.get("settings")?.fields ?? {}).sort()).toEqual([...SYNCED_SETTINGS].sort());

    const types = new Set<string>();

    for (const [id, row] of rows) {
      types.add(row.type);

      expect(JSON.stringify(row.fields)).not.toContain("due:x");

      if (row.type !== "settings") {
        const allowed = Object.keys(COLUMNS[row.type as keyof typeof COLUMNS].map);

        expect(Object.keys(row.fields).filter((k) => !allowed.includes(k))).toEqual([]);
      }

      // Every row fits its payload shape, so another device accepts it.
      const envelope = toEnvelope(id, row.type, { fields: { ...row.fields, deleted: false }, clocks: { x: "1" } });

      expect(() => fromEnvelope({ ...envelope, type: row.type })).not.toThrow();
    }

    expect([...types].sort()).toEqual(["car", "maintenanceItem", "record", "serviceItem", "settings"]);
  });

  it("applyRemote writes a record whose car is missing", async () => {
    await store.applyRemote([applied("rec-1", "record", record, "1")]);

    const raw = await db.getFirstAsync<{ id: string }>("SELECT id FROM records WHERE id = ?", ["rec-1"]);

    expect(raw?.id).toBe("rec-1");

    await store.applyRemote([applied("car-1", "car", car(null), "2")]);

    expect(await new CarRepository(db).get("car-1")).not.toBeNull();

    expect((await new RecordRepository(db).list("car-1")).map((r) => r.id)).toEqual(["rec-1"]);
  });

  it("a remote delete hides the row, a later remote restore shows it", async () => {
    const cars = new CarRepository(db);

    await store.applyRemote([applied("car-1", "car", car(null), "1")]);

    expect((await cars.list()).map((c) => c.id)).toEqual(["car-1"]);

    await store.applyRemote([applied("car-1", "car", car(T), "2")]);

    expect(await cars.list()).toEqual([]);

    await store.applyRemote([applied("car-1", "car", car(null), "3")]);

    expect((await cars.list()).map((c) => c.id)).toEqual(["car-1"]);

    const entry = (await store.entries()).get("car-1");

    expect(entry?.doc.fields.deletedAt).toBeNull();

    expect(entry?.doc.clocks.deletedAt).toBe("3");
  });

  it("writes booleans as 0/1 and reads them back as booleans", async () => {
    const item = {
      carId: "car-1",
      serviceType: "oil_change",
      name: null,
      intervalKm: 10000,
      intervalMonths: 12,
      soonKm: 1000,
      soonDays: 30,
      enabled: false,
      position: 0,
      createdAt: T,
      updatedAt: T,
      deletedAt: null,
      deleted: false,
    };

    await store.applyRemote([applied("item-1", "maintenanceItem", item, "1")]);

    const raw = await db.getFirstAsync<{ enabled: number }>("SELECT enabled FROM maintenance_items WHERE id = ?", [
      "item-1",
    ]);

    expect(raw?.enabled).toBe(0);

    expect((await store.rows()).get("item-1")?.fields.enabled).toBe(false);
  });

  it("applies only the synced settings keys", async () => {
    await new SettingsRepository(db).set("language", "ar");

    const fields = { currency: "EUR", language: "en", soon_km: "500", deleted: false };

    await store.applyRemote([applied("settings", "settings", fields, "1")]);

    const settings = new SettingsRepository(db);

    expect(await settings.get("currency", "")).toBe("EUR");

    expect(await settings.get("soon_km", "")).toBe("500");

    expect(await settings.get("language", "")).toBe("ar");
  });

  it("saveLocal then outbox returns one envelope per entity", async () => {
    const save = (id: string, hlc: string) => {
      const doc = { fields: { ...car(null) }, clocks: clocksFor(car(null), hlc) };

      return { id, envelope: toEnvelope(id, "car", doc), doc };
    };

    await store.saveLocal([save("car-1", "1"), save("car-2", "1")]);

    await store.saveLocal([save("car-1", "2")]);

    const outbox = await store.outbox();

    expect(outbox.map((e) => [e.id, e.hlc])).toEqual([
      ["car-1", "2"],
      ["car-2", "1"],
    ]);

    expect((await store.entries()).get("car-1")?.doc.clocks.make).toBe("2");

    await store.sent([outbox[1]]);

    expect((await store.outbox()).map((e) => e.id)).toEqual(["car-1"]);
  });

  it("keeps sync state and device id, and resets the state on sign-out", async () => {
    const id = await deviceId(db);

    expect(await deviceId(db)).toBe(id);

    await store.saveState({ started: true, nextSeq: 4, read: { other: 2 }, lastStatusAt: 1, lastSnapshotAt: 2 });

    expect((await store.state()).nextSeq).toBe(4);

    await store.saveLocal([
      {
        id: "car-1",
        envelope: toEnvelope("car-1", "car", { fields: car(null), clocks: {} }),
        doc: { fields: car(null), clocks: {} },
      },
    ]);

    await resetSyncState(db);

    expect(await store.state()).toEqual({ started: false, nextSeq: 1, read: {}, lastStatusAt: 0, lastSnapshotAt: 0 });

    expect(await store.outbox()).toEqual([]);

    expect((await store.entries()).size).toBe(0);

    expect(await deviceId(db)).toBe(id);
  });

  it("a fresh state's read map is its own", async () => {
    (await store.state()).read.other = 3;

    expect((await store.state()).read).toEqual({});
  });

  it("a saved keyring syncs as the keyring entity, and a remote one is saved", async () => {
    expect(await readKeyring(db)).toBeNull();

    await saveKeyring(db, '{"v":1}');

    expect(await readKeyring(db)).toBe('{"v":1}');

    expect((await store.rows()).get("keyring")).toEqual({ type: "keyring", fields: { keyring: '{"v":1}' } });

    await store.applyRemote([
      {
        id: "keyring",
        type: "keyring",
        doc: { fields: { keyring: '{"v":2}', deleted: false }, clocks: {} },
        conflict: null,
      },
    ]);

    expect(await readKeyring(db)).toBe('{"v":2}');
  });
});

describe("fields added by a newer version (timed reminders)", () => {
  // A maintenance item as a device on the version before timed reminders sends it.
  const item = {
    carId: "car-1",
    serviceType: "other",
    name: "Tire pressure",
    intervalKm: 1000,
    intervalMonths: null,
    soonKm: 100,
    soonDays: 7,
    enabled: true,
    position: 0,
    createdAt: T,
    updatedAt: T,
    deletedAt: null,
    deleted: false,
  };

  const SCHEDULE = '{"unit":"day","every":1,"from":"2026-01-01","time":"10:00"}';

  it("an item without them is accepted, and its empty columns are not recorded as a local edit", async () => {
    const change = applied("item-1", "maintenanceItem", item, "1");

    expect(() => fromEnvelope({ ...toEnvelope("item-1", "maintenanceItem", change.doc), type: "maintenanceItem" })).not.toThrow();

    await store.applyRemote([change]);

    await scan();

    // Stamping the null columns here would beat a schedule another device set before this scan.
    expect(await store.outbox()).toEqual([]);
  });

  it("a schedule and a Done reach the table, and a local Done is recorded", async () => {
    await store.applyRemote([applied("item-1", "maintenanceItem", { ...item, scheduleJson: SCHEDULE, doneAt: null }, "1")]);

    const maintenance = new MaintenanceRepository(db);

    expect((await maintenance.get("item-1"))?.schedule).toMatchObject({ unit: "day", time: "10:00" });

    await maintenance.markDone("item-1");

    await scan();

    const [sent] = await store.outbox();

    expect(fromEnvelope({ ...sent, type: "maintenanceItem" }).fields.doneAt).toEqual(expect.any(String));
  });
});

describe("an edited record", () => {
  it("is recorded again after it was sent, so the edit syncs", async () => {
    const carId = (await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 })).id;

    const records = new RecordRepository(db);

    const id = await records.addExpense(carId, { date: "2026-03-01", category: "tolls", amount_minor: 300 });

    await scan();

    await store.sent(await store.outbox());

    await records.update(id, { date: "2026-03-01", category: "tolls", amount_minor: 450 });

    await scan();

    const [after] = (await store.outbox()).filter((e) => e.id === id);

    expect(fromEnvelope({ ...after, type: "record" }).fields.amountMinor).toBe(450);
  });
});
