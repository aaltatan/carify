import { describe, expect, it } from "vitest";
import { createClock } from "../lib/hlc";
import { merge, recordLocal, type Doc } from "./merge";

const A = "019a0000-0000-7000-8000-00000000000a";

const B = "019a0000-0000-7000-8000-00000000000b";

const car = (nickname: string, extra: Record<string, unknown> = {}) => ({
  make: "Toyota",
  model: "Corolla",
  year: 2018,
  nickname,
  deleted: false,
  ...extra,
});

function mergeAll(docs: Doc[]): Doc | null {
  return docs.reduce<Doc | null>((acc, d) => merge("car", acc, d).doc, null);
}

function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];

  let s = seed;

  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1_103_515_245 + 12_345) % 2 ** 31;

    const j = s % (i + 1);

    [out[i], out[j]] = [out[j], out[i]];
  }

  return out;
}

describe("recordLocal", () => {
  it("returns null when nothing changed", () => {
    const clock = createClock(A, () => 1);

    const first = recordLocal(null, car("a"), clock.now);

    expect(first).not.toBeNull();

    expect(recordLocal(first, car("a"), clock.now)).toBeNull();
  });

  it("bumps only the changed field", () => {
    const clock = createClock(A, () => 1);

    const v1 = recordLocal(null, car("a"), clock.now) as Doc;

    const v2 = recordLocal(v1, car("a", { year: 2019 }), clock.now) as Doc;

    expect(v2.clocks.year > v1.clocks.year).toBe(true);

    expect(v2.clocks.nickname).toBe(v1.clocks.nickname);

    expect(v2.clocks.make).toBe(v1.clocks.make);
  });
});

describe("merge", () => {
  it("takes a follow-up edit", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 2);

    const v1 = recordLocal(null, car("one"), a.now) as Doc;

    b.see(v1.clocks.nickname);

    const v2 = recordLocal(v1, car("one two"), b.now) as Doc;

    const result = merge("car", v1, v2);

    expect(result.doc.fields.nickname).toBe("one two");

    expect(result.conflict).toBeNull();

    expect(merge("car", v2, v1).doc).toEqual(result.doc);
  });

  it("keeps the later of two concurrent edits to one field on both devices", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 1);

    const base = recordLocal(null, car("base"), a.now) as Doc;

    const fromA = recordLocal(base, car("edited on A"), a.now) as Doc;

    const fromB = recordLocal(base, car("edited on B"), b.now) as Doc;

    expect(merge("car", fromA, fromB).doc).toEqual(merge("car", fromB, fromA).doc);
  });

  it("merges different fields edited on two devices", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 1);

    const base = recordLocal(null, car("x"), a.now) as Doc;

    const newYear = recordLocal(base, car("x", { year: 2020 }), a.now) as Doc;

    const renamed = recordLocal(base, car("y"), b.now) as Doc;

    const result = merge("car", newYear, renamed).doc;

    expect(result.fields.year).toBe(2020);

    expect(result.fields.nickname).toBe("y");
  });

  it("gives the same result in any order, applied once or many times", () => {
    const a = createClock(A, () => 10);

    const b = createClock(B, () => 10);

    const base = recordLocal(null, car("base"), a.now) as Doc;

    const versions: Doc[] = [base];

    let onA = base;

    let onB = base;

    for (let i = 0; i < 6; i++) {
      onA = recordLocal(onA, car(`a${i}`, { year: i % 2 ? 2001 : 2002 }), a.now) as Doc;

      onB = recordLocal(
        onB,
        car(`b${i}`, { deleted: i === 3, model: i % 3 === 0 ? "Yaris" : "Corolla" }),
        b.now,
      ) as Doc;

      versions.push(onA, onB);
    }

    const expected = mergeAll(versions);

    for (let seed = 1; seed <= 50; seed++) {
      const withRepeats = shuffled([...versions, ...versions.slice(0, seed % versions.length)], seed);

      expect(mergeAll(withRepeats)).toEqual(expected);
    }
  });

  it("lets a later restore beat an earlier delete", () => {
    const a = createClock(A, () => 1);

    const record = { carId: "c1", kind: "fuel", date: "2026-01-01", deleted: false };

    const v1 = recordLocal(null, record, a.now) as Doc;

    const deleted = recordLocal(v1, { ...record, deleted: true }, a.now) as Doc;

    const restored = recordLocal(deleted, record, a.now) as Doc;

    expect(merge("record", restored, deleted).doc.fields.deleted).toBe(false);

    expect(merge("record", deleted, restored).doc.fields.deleted).toBe(false);
  });
});
