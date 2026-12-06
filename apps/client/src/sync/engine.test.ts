import { describe, expect, it } from "vitest";
import { createClock } from "../lib/hlc";
import { createEngine, Locked, type Cipher, type Entry, type Row, type Store, type SyncState } from "./engine";
import { LogBatch, logPath, toEnvelope, type Envelope } from "./files";
import type { EntityType } from "./merge";
import { memoryTransport, type Transport } from "./transport/transport";

function memoryStore() {
  const rows = new Map<string, Row>();

  const entries = new Map<string, Entry>();

  const outbox = new Map<string, Envelope>();

  let state: SyncState = { started: false, nextSeq: 1, read: {}, lastStatusAt: 0, lastSnapshotAt: 0 };

  const store: Store = {
    rows: async () => new Map(rows),
    entries: async () => new Map(entries),
    async saveLocal(changes) {
      for (const c of changes) {
        entries.set(c.id, { type: c.envelope.type as EntityType, doc: c.doc });

        outbox.set(c.id, c.envelope);
      }
    },
    async applyRemote(changes) {
      for (const c of changes) {
        entries.set(c.id, { type: c.type, doc: c.doc });

        if (outbox.has(c.id)) {
          outbox.set(c.id, toEnvelope(c.id, c.type, c.doc));
        }

        const { deleted, ...fields } = c.doc.fields;

        if (deleted) {
          rows.delete(c.id);
        } else {
          rows.set(c.id, { type: c.type, fields });
        }
      }
    },
    outbox: async () => [...outbox.values()],
    async sent(envelopes) {
      for (const e of envelopes) {
        if (outbox.get(e.id)?.hlc === e.hlc) {
          outbox.delete(e.id);
        }
      }
    },
    state: async () => structuredClone(state),
    saveState: async (s) => void (state = structuredClone(s)),
  };

  return { store, rows };
}

const STAMP = "2026-01-01T00:00:00.000Z";

const car = (nickname: string, year = 2018, profileJson = "{}") => ({
  type: "car" as const,
  fields: {
    make: "Toyota",
    model: "Corolla",
    year,
    nickname,
    profileJson,
    archivedAt: null,
    createdAt: STAMP,
    updatedAt: STAMP,
    deletedAt: null,
  },
});

const record = (carId: string, amountMinor: number) => ({
  type: "record" as const,
  fields: {
    carId,
    kind: "fuel",
    date: "2026-01-01",
    odometerValue: 12_000,
    odometerUnit: "km",
    amountMinor,
    dataJson: "{}",
    createdAt: STAMP,
    updatedAt: STAMP,
    deletedAt: null,
  },
});

function world() {
  const cloud = memoryTransport();

  let time = 1_000_000;

  const device = (id: string) => {
    const local = memoryStore();

    // Every path this device creates, replaces or deletes in cloud storage.
    const writes: string[] = [];

    const transport: Transport = {
      ...cloud,
      create: (path, body) => (writes.push(path), cloud.create(path, body)),
      put: (path, body) => (writes.push(path), cloud.put(path, body)),
      remove: (path) => (writes.push(path), cloud.remove(path)),
    };

    // Stand-in for the Rust cipher: "ready" when this device holds the keyring row's key.
    const keys = { held: null as string | null };

    const cipher: Cipher = {
      async status() {
        const keyring = local.rows.get("keyring")?.fields.keyring;

        return keyring === undefined ? "off" : keyring === keys.held ? "ready" : "locked";
      },
      encrypt: async (items) => items.map((i) => `enc:${i.ad}:${[...i.text].reverse().join("")}`),
      async decrypt(items) {
        return items.map((i) => {
          if (!i.text.startsWith(`enc:${i.ad}:`)) {
            throw new Error("cannot_decrypt");
          }

          return [...i.text.slice(`enc:${i.ad}:`.length)].reverse().join("");
        });
      },
    };

    const engine = createEngine({
      transport,
      store: local.store,
      cipher,
      clock: createClock(id, () => time),
      deviceId: id,
      deviceName: id,
      platform: "test",
      now: () => time,
    });

    return { ...local, engine, keys, writes };
  };

  return { cloud, device, tick: (ms: number) => (time += ms) };
}

const A = "019a0000-0000-7000-8000-00000000000a";

const B = "019a0000-0000-7000-8000-00000000000b";

const C = "019a0000-0000-7000-8000-00000000000c";

const DAYS_2 = 2 * 24 * 3_600_000;

const visible = (rows: Map<string, Row>) => Object.fromEntries([...rows].sort(([x], [y]) => x.localeCompare(y)));

/** A car from device B, next to an entity type this app version doesn't know. */
const fromNewerVersion = () => {
  const future = { id: "f1", type: "futureThing", hlc: "0000000001000-0000-0000000b" };

  const carEnvelope = toEnvelope("c1", "car", {
    fields: { ...car("from the future").fields, deleted: false },
    clocks: { nickname: "0000000001000-0000-0000000b" },
  });

  return [{ ...future, deleted: false, encrypted: false, payload: '{"whatever":1}' }, carEnvelope];
};

describe("sync engine", () => {
  it("skips entity types from newer app versions in a log batch", async () => {
    const w = world();

    const a = w.device(A);

    const batch = { device_id: B, seq: 1, created_at: 1, changes: fromNewerVersion() };

    w.cloud.files.set(`log/${B}/0000000001.json`, JSON.stringify(batch));

    const { pulled } = await a.engine.sync();

    expect(pulled).toBe(1);

    expect(a.rows.get("c1")?.fields.nickname).toBe("from the future");

    expect(a.rows.has("f1")).toBe(false);

    expect(JSON.parse(w.cloud.files.get(`devices/${A}.json`) ?? "{}").read[B]).toBe(1);
  });

  it("skips entity types from newer app versions in a snapshot", async () => {
    const w = world();

    const a = w.device(A);

    const snapshot = { device_id: B, created_at: 1, seq: 0, read: {}, entities: fromNewerVersion() };

    w.cloud.files.set(`snapshots/${B}.json`, JSON.stringify(snapshot));

    await a.engine.sync();

    expect(a.rows.get("c1")?.fields.nickname).toBe("from the future");

    expect(a.rows.has("f1")).toBe(false);
  });

  it("copies a new car and its record to another device", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("c1", car("daily"));

    a.rows.set("r1", record("c1", 4_500));

    await a.engine.sync();

    const { pulled } = await b.engine.sync();

    expect(pulled).toBe(2);

    expect(visible(b.rows)).toEqual(visible(a.rows));

    expect(w.cloud.files.has("log/" + A + "/0000000001.json")).toBe(true);
  });

  it("converges after concurrent edits, merging field by field", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("c1", car("base"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(10);

    a.rows.set("c1", car("from A", 2020));

    b.rows.set("c1", car("from B"));

    await a.engine.sync();

    await b.engine.sync();

    await a.engine.sync();

    expect(visible(a.rows)).toEqual(visible(b.rows));

    expect(a.rows.get("c1")?.fields.year).toBe(2020);
  });

  it("passes a permanent delete on as a tombstone", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("r1", record("c1", 100));

    await a.engine.sync();

    await b.engine.sync();

    a.rows.delete("r1");

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.has("r1")).toBe(false);
  });

  it("cleans up read logs, and a new device starts from the snapshot", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("c1", car("one"));

    a.rows.set("r1", record("c1", 1));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(DAYS_2);

    a.rows.set("r2", record("c1", 2));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(DAYS_2);

    await a.engine.sync();

    expect([...w.cloud.files.keys()].filter((p) => p.startsWith(`log/${A}/`))).toEqual([]);

    const c = w.device(C);

    await c.engine.sync();

    expect(visible(c.rows)).toEqual(visible(a.rows));
  });

  it("splits uploads into batches Drive accepts", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    const big = JSON.stringify({ notes: "x".repeat(2_000_000) });

    a.rows.set("c1", car("one", 2018, big));

    a.rows.set("c2", car("two", 2018, big));

    await a.engine.sync();

    expect([...w.cloud.files.keys()].filter((p) => p.startsWith(`log/${A}/`)).sort()).toEqual([
      `log/${A}/0000000001.json`,
      `log/${A}/0000000002.json`,
    ]);

    await b.engine.sync();

    expect(visible(b.rows)).toEqual(visible(a.rows));
  });

  it("never writes or deletes another device's files", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("c1", car("one"));

    b.rows.set("c2", car("two"));

    for (let i = 0; i < 3; i++) {
      await a.engine.sync();

      await b.engine.sync();

      w.tick(DAYS_2);
    }

    expect(a.writes.length).toBeGreaterThan(0);

    expect(a.writes.filter((p) => !p.includes(A))).toEqual([]);

    expect(b.writes.filter((p) => !p.includes(B))).toEqual([]);

    expect(visible(a.rows)).toEqual(visible(b.rows));
  });

  it("keeps data out of cloud storage in plain text once encryption is on; a locked device uploads nothing", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    w.tick(DAYS_2);

    a.rows.set("c1", car("secret plan"));

    await a.engine.sync();

    // A turns encryption on.
    a.rows.set("keyring", { type: "keyring", fields: { keyring: "K1" } });

    a.keys.held = "K1";

    await a.engine.encryptAll();

    await a.engine.sync();

    const text = (path: string) => w.cloud.files.get(path) ?? "";

    // The snapshot was rewritten encrypted, and (no other device yet) the plain-text log was cleaned up.
    expect([...w.cloud.files.values()].filter((body) => body.includes("secret plan"))).toEqual([]);

    expect(text(`snapshots/${A}.json`)).toContain("K1");

    // B has no key yet: it learns that encryption is on and stops, without uploading its own car.
    b.rows.set("c2", car("private on B"));

    await expect(b.engine.sync()).rejects.toThrow(Locked);

    expect(b.rows.get("keyring")?.fields.keyring).toBe("K1");

    expect([...w.cloud.files.keys()].some((p) => p.startsWith(`log/${B}/`))).toBe(false);

    // After the passphrase, B gets A's cars and sends its own, encrypted.
    b.keys.held = "K1";

    await b.engine.encryptAll();

    await b.engine.sync();

    expect(b.rows.get("c1")?.fields.nickname).toBe("secret plan");

    for (const [path, body] of w.cloud.files) {
      if (path.startsWith(`log/${B}/`)) {
        expect(body).not.toContain("private on B");
      }
    }

    await a.engine.sync();

    expect(visible(a.rows)).toEqual(visible(b.rows));
  });

  it("turning encryption on re-queues every entity, and they go up encrypted", async () => {
    const w = world();

    const a = w.device(A);

    a.rows.set("c1", car("mine"));

    a.rows.set("r1", record("c1", 4_500));

    await a.engine.sync();

    expect(await a.store.outbox()).toEqual([]);

    a.rows.set("keyring", { type: "keyring", fields: { keyring: "K1" } });

    a.keys.held = "K1";

    await a.engine.encryptAll();

    expect((await a.store.outbox()).map((e) => e.id).sort()).toEqual(["c1", "keyring", "r1"]);

    await a.engine.sync();

    const batch = LogBatch.parse(JSON.parse(w.cloud.files.get(logPath(A, 2)) ?? ""));

    expect(Object.fromEntries(batch.changes.map((e) => [e.id, e.encrypted]))).toEqual({
      c1: true,
      r1: true,
      keyring: false,
    });
  });

  it("a payload moved to another entity fails to decrypt and is not applied", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("keyring", { type: "keyring", fields: { keyring: "K1" } });

    a.keys.held = "K1";

    b.keys.held = "K1";

    a.rows.set("c1", car("mine"));

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.get("c1")?.fields.nickname).toBe("mine");

    // Someone with access to the Drive folder copies c1's ciphertext onto another id.
    const sealed = LogBatch.parse(JSON.parse(w.cloud.files.get(logPath(A, 1)) ?? "")).changes.find(
      (e) => e.id === "c1",
    );

    const forged: LogBatch = { device_id: C, seq: 1, created_at: 0, changes: [{ ...sealed!, id: "c2" }] };

    await w.cloud.create(logPath(C, 1), JSON.stringify(forged));

    await expect(b.engine.sync()).rejects.toThrow("cannot_decrypt");

    expect(b.rows.has("c2")).toBe(false);
  });

  it("a device that just received a keyring uploads no plaintext snapshot", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    b.rows.set("c2", car("private on B"));

    // B starts before encryption is on, so the keyring reaches it in a pull, not in its start.
    await b.engine.sync();

    a.rows.set("keyring", { type: "keyring", fields: { keyring: "K1" } });

    a.keys.held = "K1";

    await a.engine.sync();

    // B's daily snapshot is due; the pull brings only the keyring, nothing B would fail to decrypt.
    w.tick(DAYS_2);

    await expect(b.engine.sync()).rejects.toThrow(Locked);

    expect(b.rows.get("keyring")?.fields.keyring).toBe("K1");

    expect(w.cloud.files.has(`snapshots/${B}.json`)).toBe(false);
  });
});
