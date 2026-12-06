import { expect, test } from "vitest";
import type { Car } from "../data/repositories/cars";
import type { StoredRecord } from "../data/repositories/records";
import { DEFAULT_PREFS, type Prefs } from "../providers/prefs";
import { entriesCsv, serviceSheet } from "./entries";

const t = (key: string) => key;

const prefs: Prefs = { ...DEFAULT_PREFS, language: "en" };

const base = { car_id: "c", created_at: "2026-01-01T00:00:00.000Z" };

// Newest first, as RecordRepository.list returns them.
const records: StoredRecord[] = [
  {
    ...base,
    id: "2",
    kind: "service",
    date: "2026-02-01",
    data: {
      date: "2026-02-01",
      service_type: "oil_change",
      odometer: { value: 10000, unit: "km" },
      description: "",
      performed_by: "Ali, Sons",
      parts_replaced: ["filter", "oil"],
      cost_minor: 4550,
      notes: "",
    },
  },
  {
    ...base,
    id: "1",
    kind: "fuel",
    date: "2026-01-01",
    data: { date: "2026-01-01", volume: { value: 40, unit: "l" }, fuel_type: "gasoline", total_price_minor: 6000, is_full_tank: true },
  },
];

test("the csv lists entries oldest first with plain numbers", () => {
  const lines = entriesCsv(records, prefs, t).replace("﻿", "").trim().split("\r\n");

  expect(lines).toHaveLength(3);

  expect(lines[1]).toBe("2026-01-01,expense_category.fuel,,60,40,l,,,,");

  expect(lines[2]).toBe('2026-02-01,service_type.oil_change,10000,45.5,,,"Ali, Sons",,,filter; oil');
});

test("the service sheet holds only services and their total", () => {
  const car = { id: "c", profile: { make: "Toyota", model: "Corolla", year: 2019, identifier: { vin: "JT123" } } } as unknown as Car;

  const sheet = serviceSheet(car, records, prefs, "en", t);

  expect(sheet.title).toBe("export.sheet_title: Toyota Corolla 2019");

  expect(sheet.facts[0]).toEqual(["car.vin", "JT123"]);

  expect(sheet.rows).toHaveLength(1);

  expect(sheet.rows[0][4]).toBe("filter, oil");

  expect(sheet.total).toEqual(["reports.total", "$45.50"]);
});
