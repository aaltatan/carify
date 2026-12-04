import { test, expect } from "vitest";
import { labelKey, units } from "../domain/units";
import ar from "./ar.json";
import en from "./en.json";

const flatten = (obj: object, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

const has = (dict: object, key: string) => flatten(dict).includes(key);

// Plural variants differ by language (Arabic has six), so compare keys without the suffix.
const baseKeys = (dict: object) =>
  [...new Set(flatten(dict).map((k) => k.replace(/_(zero|one|two|few|many|other)$/, "")))].sort();

test("english and arabic have identical key sets", () => {
  expect(baseKeys(ar)).toEqual(baseKeys(en));
});

test("no translation is empty", () => {
  for (const dict of [en, ar]) {
    const values = flatten(dict).map((k) =>
      k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], dict),
    );

    expect(values.filter((v) => typeof v !== "string" || v.trim() === "")).toEqual([]);
  }
});

test("every unit of every family has a label", () => {
  for (const id of units.families()) {
    for (const unit of units.family(id).units) {
      expect([labelKey(id, unit), has(en, labelKey(id, unit))]).toEqual([labelKey(id, unit), true]);
    }
  }
});

// Task 3 restores the enum-label, pickLanguage and plural cases once src/i18n/index.ts is rewritten.
