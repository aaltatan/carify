import { z } from "zod";
import type { Doc, EntityType } from "./merge";

/** The unit of sync. Storage never looks inside `payload`. */
export const Envelope = z.object({
  id: z.string(),
  // Any string: a type from a newer app version is skipped by the engine, not a parse failure.
  type: z.string(),
  hlc: z.string(),
  deleted: z.boolean(),
  encrypted: z.boolean(),
  payload: z.string(),
});

export type Envelope = z.infer<typeof Envelope>;

export const LogBatch = z.object({
  device_id: z.string(),
  seq: z.number().int().positive(),
  created_at: z.number(),
  changes: z.array(Envelope),
});

export type LogBatch = z.infer<typeof LogBatch>;

export const Snapshot = z.object({
  device_id: z.string(),
  created_at: z.number(),
  /** The last own log batch this snapshot includes. */
  seq: z.number().int().nonnegative(),
  read: z.record(z.string(), z.number()),
  entities: z.array(Envelope),
});

export type Snapshot = z.infer<typeof Snapshot>;

export const DeviceStatus = z.object({
  device_id: z.string(),
  name: z.string(),
  platform: z.string(),
  last_seen_at: z.number(),
  read: z.record(z.string(), z.number()),
});

export type DeviceStatus = z.infer<typeof DeviceStatus>;

const nullableString = z.string().nullable();

const nullableNumber = z.number().nullable();

const Clocks = z.record(z.string(), z.string());

/** Payload shapes, checked for every envelope that arrives from another device. */
const PAYLOADS = {
  car: z.object({
    make: z.string(),
    model: z.string(),
    year: z.number().int(),
    nickname: nullableString,
    profileJson: z.string(),
    archivedAt: nullableString,
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: nullableString,
    clocks: Clocks,
  }),
  maintenanceItem: z.object({
    carId: z.string(),
    serviceType: z.string(),
    name: nullableString,
    intervalKm: z.number().int().nullable(),
    intervalMonths: z.number().int().nullable(),
    soonKm: z.number().int(),
    soonDays: z.number().int(),
    enabled: z.boolean(),
    // Optional: a device on an older version doesn't send them.
    scheduleJson: nullableString.optional(),
    doneAt: nullableString.optional(),
    position: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: nullableString,
    clocks: Clocks,
  }),
  record: z.object({
    carId: z.string(),
    kind: z.string(),
    date: z.string(),
    odometerValue: nullableNumber,
    odometerUnit: nullableString,
    amountMinor: z.number().int().nullable(),
    dataJson: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: nullableString,
    clocks: Clocks,
  }),
  serviceItem: z.object({
    serviceId: z.string(),
    maintenanceItemId: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: nullableString,
    clocks: Clocks,
  }),
  // Checked field by field (with defaults) where it's applied, like the local settings row.
  settings: z.looseObject({ clocks: Clocks }),
  // The passphrase-wrapped master key (JSON made in Rust); one field, so it can't merge half-and-half.
  keyring: z.object({ keyring: z.string(), clocks: Clocks }),
} satisfies Record<EntityType, z.ZodType>;

export const ENTITY_TYPES = Object.keys(PAYLOADS) as EntityType[];

export function isEntityType(type: string): type is EntityType {
  return Object.hasOwn(PAYLOADS, type);
}

/** The fields this version knows for a type, plus `deleted` (settings: only `deleted`, its keys are loose). */
export function knownFields(type: EntityType): string[] {
  return [...Object.keys(PAYLOADS[type].shape).filter((k) => k !== "clocks"), "deleted"];
}

export function toEnvelope(id: string, type: EntityType, doc: Doc): Envelope {
  const { deleted, ...fields } = doc.fields;

  const hlc = Object.values(doc.clocks).reduce((a, b) => (b > a ? b : a), "");

  return {
    id,
    type,
    hlc,
    deleted: deleted === true,
    encrypted: false,
    payload: JSON.stringify({ ...fields, clocks: doc.clocks }),
  };
}

/** Throws if the payload doesn't match its type's shape. */
export function fromEnvelope(envelope: Envelope & { type: EntityType }): Doc {
  const payload: { clocks: Record<string, string> } & Record<string, unknown> = PAYLOADS[envelope.type].parse(
    JSON.parse(envelope.payload),
  );

  const { clocks, ...fields } = payload;

  return { fields: { ...fields, deleted: envelope.deleted }, clocks };
}

export const logPath = (deviceId: string, seq: number) => `log/${deviceId}/${String(seq).padStart(10, "0")}.json`;
