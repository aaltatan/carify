import { test, expect } from "vitest";
import * as enums from "../domain/enums";
import { labelKey, units } from "../domain/units";
import ar from "./ar.json";
import en from "./en.json";
import i18n, { ENUM_GROUPS, pickLanguage } from "./index";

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

test("every enum value has a label in both languages", () => {
  for (const [group, values] of Object.entries(ENUM_GROUPS)) {
    for (const value of values) {
      expect([group, value, has(en, `${group}.${value}`)]).toEqual([group, value, true]);
      expect([group, value, has(ar, `${group}.${value}`)]).toEqual([group, value, true]);
    }
  }

  expect(ENUM_GROUPS.service_type).toBe(enums.SERVICE_TYPES);
});

test("the first launch picks arabic only for arabic devices", () => {
  expect(pickLanguage("ar")).toBe("ar");

  expect(pickLanguage("fr")).toBe("en");

  expect(pickLanguage(null)).toBe("en");
});

test("counts use the plural form of each language", async () => {
  await i18n.changeLanguage("ar");

  expect(i18n.t("garage.due_count", { count: 1 })).toBe("بند واحد مستحق");

  expect(i18n.t("garage.due_count", { count: 2 })).toBe("بندان مستحقان");

  expect(i18n.t("garage.due_count", { count: 3 })).toBe("3 بنود مستحقة");

  expect(i18n.t("garage.due_count", { count: 11 })).toBe("11 بندًا مستحقًا");

  await i18n.changeLanguage("en");

  expect(i18n.t("garage.due_count", { count: 1 })).toBe("1 item due");

  expect(i18n.t("garage.due_count", { count: 4 })).toBe("4 items due");
});
