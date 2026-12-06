import type { Clock } from "../lib/hlc";
import { DeviceStatus, Envelope, fromEnvelope, isEntityType, LogBatch, logPath, Snapshot, toEnvelope } from "./files";
import { merge, recordLocal, type Doc, type EntityType } from "./merge";
import type { Transport } from "./transport/transport";

/** One entity as this device has it. */
export type Entry = { type: EntityType; doc: Doc };

/** What the expanded tables hold now: an entity's synced fields without `deleted`. */
export type Row = { type: EntityType; fields: Record<string, unknown> };

export type Applied = { id: string; type: EntityType; doc: Doc; conflict: null };

export type SyncState = {
  /** False until this device has loaded a snapshot (or found none). */
  started: boolean;
  nextSeq: number;
  /** Other device → last log batch applied. */
  read: Record<string, number>;
  lastStatusAt: number;
  lastSnapshotAt: number;
};

/** Local storage, injected so the engine runs without Tauri (tests use an in-memory one). */
export interface Store {
  rows(): Promise<Map<string, Row>>;
  entries(): Promise<Map<string, Entry>>;
  /** Saves new local versions and queues them for upload (one pending upload per entity). */
  saveLocal(changes: { id: string; envelope: Envelope; doc: Doc }[]): Promise<void>;
  /** Writes merged versions into the expanded tables and the entity copies; replaces pending uploads. */
  applyRemote(changes: Applied[]): Promise<void>;
  outbox(): Promise<Envelope[]>;
  /** Drops queued uploads that haven't changed since they were read. */
  sent(envelopes: Envelope[]): Promise<void>;
  state(): Promise<SyncState>;
  saveState(state: SyncState): Promise<void>;
}

type Sealable = { text: string; ad: string };

/** End-to-end encryption, injected: Rust does the crypto in the app, tests use a stand-in. */
export interface Cipher {
  /** "off": no keyring yet; "locked": encryption is on but this device doesn't hold the key. */
  status(): Promise<"off" | "ready" | "locked">;
  encrypt(items: Sealable[]): Promise<string[]>;
  decrypt(items: Sealable[]): Promise<string[]>;
}

/** Encryption is on and this device needs the passphrase. Nothing is uploaded until then. */
export class Locked extends Error {
  constructor() {
    super("locked");
  }
}

/** A local edit landed after this round recorded local changes; the next round records it, then applies. */
export class LocalEditRaced extends Error {
  constructor() {
    super("local_edit_raced");
  }
}

/** Ties a ciphertext to its entity, so storage can't move a payload to another one or flip `deleted`. */
const sealedFor = (e: Envelope) => `${e.id}|${e.type}|${e.deleted}`;

export type EngineOptions = {
  transport: Transport;
  store: Store;
  /** Leave out to sync in plain text (tests). */
  cipher?: Cipher;
  clock: Clock;
  deviceId: string;
  deviceName: string;
  platform: string;
  now?: () => number;
};

const HOUR = 3_600_000;

const DAY = 24 * HOUR;

const ACTIVE_DAYS = 90;

/** Drive's multipart upload takes up to 5 MB; stay well below it. */
const MAX_BATCH_BYTES = 3_000_000;

const bytes = (s: string) => new TextEncoder().encode(s).length;

export function createEngine({
  transport,
  store,
  cipher,
  clock,
  deviceId,
  deviceName,
  platform,
  now = Date.now,
}: EngineOptions) {
  /** Turns local edits (anything the expanded tables hold that the entity copies don't) into new versions. */
  async function recordLocalChanges() {
    const [rows, entries] = await Promise.all([store.rows(), store.entries()]);

    const changes: { id: string; envelope: Envelope; doc: Doc }[] = [];

    for (const id of new Set([...rows.keys(), ...entries.keys()])) {
      const row = rows.get(id);

      const entry = entries.get(id);

      const type = (row ?? entry)?.type;

      if (!type) {
        continue;
      }

      // A row that is gone means the entity was deleted for good: keep its last values in the tombstone.
      const last = entry?.doc.fields ?? {};

      const current = row ? { ...row.fields, deleted: false } : { ...last, deleted: true };

      const doc = recordLocal(entry?.doc ?? null, current, clock.now);

      if (doc) {
        changes.push({ id, envelope: toEnvelope(id, type, doc), doc });
      }
    }

    if (changes.length > 0) {
      await store.saveLocal(changes);
    }
  }

  const status = async () => (cipher ? cipher.status() : "off");

  /** Encrypts payloads on the way out once encryption is on. The keyring itself stays readable. */
  async function seal(envelopes: Envelope[]): Promise<Envelope[]> {
    const todo = envelopes.filter((e) => !e.encrypted && e.type !== "keyring");

    if (!cipher || todo.length === 0) {
      return envelopes;
    }

    const current = await status();

    if (current === "off") {
      return envelopes;
    }

    // A keyring can arrive mid-round (a pull before the snapshot): never upload plain text then.
    if (current === "locked") {
      throw new Locked();
    }

    const sealed = await cipher.encrypt(todo.map((e) => ({ text: e.payload, ad: sealedFor(e) })));

    const byId = new Map(todo.map((e, i) => [e, { ...e, encrypted: true, payload: sealed[i] }]));

    return envelopes.map((e) => byId.get(e) ?? e);
  }

  /** Decrypts what arrives. Throws Locked if something is encrypted and this device has no key. */
  async function unseal(envelopes: Envelope[]): Promise<Envelope[]> {
    const todo = envelopes.filter((e) => e.encrypted);

    if (todo.length === 0) {
      return envelopes;
    }

    if (!cipher || (await status()) !== "ready") {
      throw new Locked();
    }

    const plain = await cipher.decrypt(todo.map((e) => ({ text: e.payload, ad: sealedFor(e) })));

    const byId = new Map(todo.map((e, i) => [e, { ...e, encrypted: false, payload: plain[i] }]));

    return envelopes.map((e) => byId.get(e) ?? e);
  }

  async function push(state: SyncState) {
    const pending = await seal(await store.outbox());

    let batch: Envelope[] = [];

    let size = 0;

    const flush = async () => {
      if (batch.length === 0) {
        return;
      }

      const body: LogBatch = { device_id: deviceId, seq: state.nextSeq, created_at: now(), changes: batch };

      // "exists" means an earlier upload of this batch landed but its reply was lost: it's sent.
      await transport.create(logPath(deviceId, state.nextSeq), JSON.stringify(body));

      await store.sent(batch);

      state.nextSeq++;

      await store.saveState(state);

      batch = [];

      size = 0;
    };

    for (const envelope of pending) {
      const n = bytes(JSON.stringify(envelope));

      if (size + n > MAX_BATCH_BYTES) {
        await flush();
      }

      batch.push(envelope);

      size += n;
    }

    await flush();
  }

  async function apply(envelopes: Envelope[]): Promise<number> {
    // The keyring goes first: it is what unlocks the rest (and a locked device needs it to ask).
    const keyrings = envelopes.filter((e) => e.type === "keyring");

    if (keyrings.length > 0 && keyrings.length < envelopes.length) {
      return (await apply(keyrings)) + (await apply(envelopes.filter((e) => e.type !== "keyring")));
    }

    const entries = await store.entries();

    const applied = new Map<string, Applied>();

    for (const envelope of await unseal(envelopes)) {
      // Types from a newer app version are skipped, not fatal.
      if (!isEntityType(envelope.type)) {
        continue;
      }

      const type = envelope.type;

      clock.see(envelope.hlc);

      const remote = fromEnvelope({ ...envelope, type });

      const local = applied.get(envelope.id)?.doc ?? entries.get(envelope.id)?.doc ?? null;

      const { doc, conflict } = merge(type, local, remote);

      if (JSON.stringify(doc) !== JSON.stringify(local)) {
        applied.set(envelope.id, { id: envelope.id, type, doc, conflict });
      }
    }

    if (applied.size > 0) {
      await store.applyRemote([...applied.values()]);
    }

    return applied.size;
  }

  /** A new device starts from the newest snapshot instead of reading every log from the start. */
  async function start(state: SyncState) {
    let newest: Snapshot | null = null;

    for (const name of await transport.list("snapshots")) {
      const text = await transport.read(`snapshots/${name}`);

      const snap = text === null ? null : Snapshot.parse(JSON.parse(text));

      if (snap && (!newest || snap.created_at > newest.created_at)) {
        newest = snap;
      }
    }

    if (newest) {
      await apply(newest.entities);

      state.read = { ...newest.read, [newest.device_id]: newest.seq };

      delete state.read[deviceId];
    }

    state.started = true;

    await store.saveState(state);
  }

  async function pull(state: SyncState) {
    let changed = 0;

    let locked = false;

    for (const other of await transport.list("log")) {
      if (other === deviceId) {
        continue;
      }

      const batches: LogBatch[] = [];

      // Read this device's batches in order; a missing one ends the run until the next pull.
      for (let seq = (state.read[other] ?? 0) + 1; ; seq++) {
        const text = await transport.read(logPath(other, seq));

        if (text === null) {
          break;
        }

        batches.push(LogBatch.parse(JSON.parse(text)));
      }

      if (batches.length === 0) {
        continue;
      }

      try {
        changed += await apply(batches.flatMap((b) => b.changes));
      } catch (e) {
        // Keep reading the other devices: one of them may hold the keyring this device still needs.
        if (!(e instanceof Locked)) {
          throw e;
        }

        locked = true;

        continue;
      }

      // Saved after applying: a crash in between only means the same (idempotent) work is redone.
      state.read[other] = batches[batches.length - 1].seq;

      await store.saveState(state);
    }

    if (locked) {
      throw new Locked();
    }

    return changed;
  }

  async function writeStatus(state: SyncState) {
    const status: DeviceStatus = {
      device_id: deviceId,
      name: deviceName,
      platform,
      last_seen_at: now(),
      read: state.read,
    };

    await transport.put(`devices/${deviceId}.json`, JSON.stringify(status));

    state.lastStatusAt = now();
  }

  /** Daily: write own snapshot, then delete own log batches every active device has read. */
  async function snapshotAndCleanUp(state: SyncState) {
    const entries = await store.entries();

    const seq = state.nextSeq - 1;

    const snapshot: Snapshot = {
      device_id: deviceId,
      created_at: now(),
      seq,
      read: state.read,
      entities: await seal([...entries].map(([id, e]) => toEnvelope(id, e.type, e.doc))),
    };

    await transport.put(`snapshots/${deviceId}.json`, JSON.stringify(snapshot));

    state.lastSnapshotAt = now();

    let keepAfter = seq;

    for (const name of await transport.list("devices")) {
      const text = await transport.read(`devices/${name}`);

      const status = text === null ? null : DeviceStatus.safeParse(JSON.parse(text)).data;

      if (status && status.device_id !== deviceId && status.last_seen_at > now() - ACTIVE_DAYS * DAY) {
        keepAfter = Math.min(keepAfter, status.read[deviceId] ?? 0);
      }
    }

    for (const name of await transport.list(`log/${deviceId}`)) {
      if (Number(name.replace(".json", "")) <= keepAfter) {
        await transport.remove(`log/${deviceId}/${name}`);
      }
    }
  }

  return {
    recordLocalChanges,

    /**
     * After encryption is turned on or unlocked here: queue every entity again (it goes up
     * encrypted) and rewrite this device's snapshot soon, replacing its plain-text copy.
     */
    async encryptAll() {
      await recordLocalChanges();

      const entries = await store.entries();

      await store.saveLocal(
        [...entries].map(([id, e]) => ({ id, envelope: toEnvelope(id, e.type, e.doc), doc: e.doc })),
      );

      const state = await store.state();

      state.lastSnapshotAt = 0;

      await store.saveState(state);
    },

    /** One full round: record local edits, upload them, read other devices' changes, housekeeping. */
    async sync(): Promise<{ pulled: number }> {
      await recordLocalChanges();

      const state = await store.state();

      // Before the first push, so this device's own edits are merged onto the snapshot, not under it.
      if (!state.started) {
        await start(state);
      }

      // Encryption is on but this device can't encrypt: upload nothing rather than plain text.
      if ((await status()) === "locked") {
        throw new Locked();
      }

      await push(state);

      const before = JSON.stringify(state.read);

      const pulled = await pull(state);

      if (pulled > 0 || now() - state.lastStatusAt > HOUR || JSON.stringify(state.read) !== before) {
        await writeStatus(state);
      }

      if (now() - state.lastSnapshotAt > DAY && (await store.outbox()).length === 0) {
        await snapshotAndCleanUp(state);
      }

      await store.saveState(state);

      return { pulled };
    },
  };
}
