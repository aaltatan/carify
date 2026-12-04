import { describe, expect, it } from "vitest";
import { fromEnvelope, isEntityType, toEnvelope } from "./files";

const car = {
  make: "Toyota",
  model: "Corolla",
  year: 2018,
  nickname: null,
  profileJson: "{}",
  archivedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  deletedAt: null,
  deleted: false,
};

describe("envelopes", () => {
  it("keep a car through a round trip and drop unknown fields", () => {
    const envelope = toEnvelope("c1", "car", { fields: car, clocks: { make: "1", nickname: "2" } });

    const tampered = { ...envelope, payload: envelope.payload.replace("{", '{"junk":1,') };

    const doc = fromEnvelope({ ...tampered, type: "car" });

    expect(doc.fields).toEqual(car);

    expect(doc.clocks.nickname).toBe("2");

    expect(envelope.hlc).toBe("2");

    const fractional = toEnvelope("c1", "car", { fields: { ...car, year: 2018.5 }, clocks: { year: "1" } });

    expect(() => fromEnvelope({ ...fractional, type: "car" })).toThrow();
  });

  it("reject a payload whose field types don't match the columns", () => {
    const record = {
      carId: "c1",
      kind: "fuel",
      date: null,
      odometerValue: null,
      odometerUnit: null,
      amountMinor: null,
      dataJson: "{}",
      createdAt: "x",
      updatedAt: "x",
      deletedAt: null,
      deleted: false,
    };

    const envelope = toEnvelope("r1", "record", { fields: record, clocks: { date: "1" } });

    expect(() => fromEnvelope({ ...envelope, type: "record" })).toThrow();

    const ok = toEnvelope("r1", "record", { fields: { ...record, date: "2026-01-01" }, clocks: { date: "1" } });

    expect(fromEnvelope({ ...ok, type: "record" }).fields.odometerValue).toBeNull();
  });

  it("know only their own entity types, not Object.prototype names", () => {
    expect([isEntityType("car"), isEntityType("constructor"), isEntityType("toString")]).toEqual([true, false, false]);
  });
});
