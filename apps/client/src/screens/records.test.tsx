// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useNav } from "../app/nav";
import { CarRepository } from "../data/repositories/cars";
import { MaintenanceRepository } from "../data/repositories/maintenance";
import { RecordRepository } from "../data/repositories/records";
import { SettingsRepository } from "../data/repositories/settings";
import { today } from "../domain/dates";
import { renderWithApp, testDb } from "../test/render";
import { History } from "./History";
import { Log } from "./Log";
import { Maintenance } from "./Maintenance";
import { Reports } from "./Reports";

beforeEach(() => useNav.setState({ stack: [{ name: "garage" }, { name: "car", carId: "x" }] }));

afterEach(cleanup);

const depth = () => useNav.getState().stack.length;

async function seeded() {
  const db = await testDb();

  const car = await new CarRepository(db).create({
    make: "Toyota",
    model: "Corolla",
    year: 2010,
    purchase_info: { date: "2015-01-01", price_minor: 0, odometer_at_purchase: { value: 0, unit: "km" } },
  });

  await new RecordRepository(db).addReading(car.id, { date: "2025-01-01", odometer: { value: 250000, unit: "km" } });

  return { db, car };
}

const oilStatus = async (db: Awaited<ReturnType<typeof testDb>>, carId: string) =>
  (await new MaintenanceRepository(db).dueList(carId, today())).find((i) => i.service_type === "oil_change")?.status;

test("saving an oil service moves the oil item back to ok", async () => {
  const { db, car } = await seeded();

  expect(await oilStatus(db, car.id)).toBe("overdue");

  await renderWithApp(<Log carId={car.id} kind="service" />, db);

  fireEvent.change(await screen.findByLabelText("Odometer"), { target: { value: "250100" } });

  fireEvent.change(screen.getByLabelText("Cost (USD)"), { target: { value: "45" } });

  fireEvent.click(screen.getByText("Save"));

  await waitFor(() => expect(depth()).toBe(1));

  expect(await oilStatus(db, car.id)).toBe("ok");

  const [service] = await new RecordRepository(db).list(car.id, "service");

  expect(service.data).toMatchObject({ service_type: "oil_change", cost_minor: 4500, odometer: { value: 250100, unit: "km" } });
});

test("a lower km reading warns, still saves, and the entry shows in history", async () => {
  const { db, car } = await seeded();

  await renderWithApp(<Log carId={car.id} kind="fuel" />, db);

  fireEvent.change(await screen.findByLabelText("Odometer"), { target: { value: "١٠٠٠" } });

  expect(screen.getByText(/lower than the current reading/)).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "40" } });

  fireEvent.click(screen.getByText("Save"));

  await waitFor(() => expect(depth()).toBe(1));

  expect(await new RecordRepository(db).currentKm(car.id)).toBe(1000);

  cleanup();

  await renderWithApp(<History carId={car.id} />, db);

  expect(await screen.findByText(/1,000 km/)).toBeTruthy();
});

test("a required field left empty blocks the save", async () => {
  const { db, car } = await seeded();

  await renderWithApp(<Log carId={car.id} kind="fuel" />, db);

  fireEvent.click(await screen.findByText("Save"));

  expect(screen.getByText("Required")).toBeTruthy();

  expect(depth()).toBe(2);
});

test("history lists entries and deletes one after confirming", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const records = new RecordRepository(db);

  await records.addExpense(car.id, { date: "2026-03-01", category: "tolls", amount_minor: 300 });

  await records.addFuel(car.id, { date: "2026-03-02", volume: { value: 40, unit: "l" }, total_price_minor: 6000 });

  await renderWithApp(<History carId={car.id} />, db);

  expect(await screen.findByText("Tolls")).toBeTruthy();

  // The row title and its filter chip.
  expect(screen.getAllByText("Fuel")).toHaveLength(2);

  fireEvent.click(screen.getAllByLabelText(/^Delete:/)[1]);

  fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete"));

  await waitFor(async () => expect(await records.list(car.id)).toHaveLength(1));

  expect((await records.list(car.id))[0].kind).toBe("fuel");
});

test("reports show the year total, categories, cost per km and efficiency", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const records = new RecordRepository(db);

  const year = new Date().getFullYear();

  await records.addFuel(car.id, { date: `${year}-01-01`, volume: { value: 40, unit: "l" }, odometer: { value: 1000, unit: "km" }, total_price_minor: 5000 });

  await records.addFuel(car.id, { date: `${year}-01-15`, volume: { value: 40, unit: "l" }, odometer: { value: 1500, unit: "km" }, total_price_minor: 5000 });

  await records.addService(car.id, { date: `${year}-02-01`, service_type: "oil_change", cost_minor: 4000 });

  await renderWithApp(<Reports carId={car.id} />, db);

  expect(await screen.findByText("$140.00")).toBeTruthy();

  expect(screen.getByText("Maintenance")).toBeTruthy();

  expect(screen.getByText("Oil and oil filter")).toBeTruthy();

  expect(screen.getByText("$0.28")).toBeTruthy();

  // The average, and January in the efficiency by month.
  expect(screen.getAllByText("12.5 km/L")).toHaveLength(2);

  // $100 for 80 litres.
  expect(screen.getByText("Fuel price by month")).toBeTruthy();

  expect(screen.getByText("$1.25 / L")).toBeTruthy();
});

test("a year without payments says so", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  await renderWithApp(<Reports carId={car.id} />, db);

  expect(await screen.findByText("No payments recorded for this period")).toBeTruthy();
});

test("cost per distance follows the distance unit", async () => {
  const db = await testDb();

  await new SettingsRepository(db).set("unit.length", "mi");

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const records = new RecordRepository(db);

  const year = new Date().getFullYear();

  await records.addFuel(car.id, { date: `${year}-01-01`, volume: { value: 40, unit: "l" }, odometer: { value: 1000, unit: "km" }, total_price_minor: 5000 });

  await records.addFuel(car.id, { date: `${year}-01-15`, volume: { value: 40, unit: "l" }, odometer: { value: 1500, unit: "km" }, total_price_minor: 9000 });

  await renderWithApp(<Reports carId={car.id} />, db);

  expect(await screen.findByText("Cost per mi")).toBeTruthy();

  // $140 over 500 km (310.7 mi)
  expect(screen.getByText("$0.45")).toBeTruthy();
});

test("an interval of 0 months is reported as not valid, not as missing", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  await renderWithApp(<Maintenance carId={car.id} />, db);

  fireEvent.change((await screen.findAllByLabelText("Every (months)")).slice(-1)[0], { target: { value: "0" } });

  fireEvent.click(screen.getByText("Add"));

  expect(await screen.findByText("Not valid")).toBeTruthy();

  expect(screen.queryByText("Set km, months, or both")).toBeNull();
});

test("editing an interval on the schedule saves it in km", async () => {
  const { db, car } = await seeded();

  await renderWithApp(<Maintenance carId={car.id} />, db);

  // The add-item select also lists "Oil and oil filter", so target the schedule row.
  fireEvent.click(await screen.findByRole("button", { name: /Oil and oil filter/ }));

  fireEvent.change(screen.getAllByLabelText("Every (km)")[0], { target: { value: "٨٠٠٠" } });

  fireEvent.click(screen.getByText("Save"));

  await waitFor(async () => {
    const oil = (await new MaintenanceRepository(db).list(car.id)).find((i) => i.service_type === "oil_change");

    expect(oil?.interval_km).toBe(8000);
  });
});

const saveExpense = async (db: Awaited<ReturnType<typeof testDb>>, carId: string, notifier: { reschedule(): Promise<void> }) => {
  await renderWithApp(<Log carId={carId} kind="expense" />, db, notifier);

  fireEvent.change(await screen.findByLabelText("Amount (USD)"), { target: { value: "3" } });

  fireEvent.click(screen.getByText("Save"));

  await waitFor(() => expect(depth()).toBe(1));
};

test("reminders are recomputed once per save", async () => {
  const { db, car } = await seeded();

  const notifier = { reschedule: vi.fn(async () => {}) };

  await saveExpense(db, car.id, notifier);

  expect(notifier.reschedule).toHaveBeenCalledTimes(1);
});

test("a failure while recomputing reminders does not undo or repeat the save", async () => {
  const { db, car } = await seeded();

  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

  const notifier = { reschedule: vi.fn(async () => Promise.reject(new Error("native failure"))) };

  await saveExpense(db, car.id, notifier);

  expect(screen.queryByText("Not valid")).toBeNull();

  expect(await new RecordRepository(db).list(car.id, "expense")).toHaveLength(1);

  expect(depth()).toBe(1);

  expect(notifier.reschedule).toHaveBeenCalledTimes(1);

  warn.mockRestore();
});

test("an entry opened from history is edited in place", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const records = new RecordRepository(db);

  const id = await records.addExpense(car.id, { date: "2026-03-01", category: "tolls", amount_minor: 300, vendor: "Road" });

  await renderWithApp(<History carId={car.id} />, db);

  fireEvent.click(await screen.findByLabelText(/^Edit: Tolls/));

  expect(useNav.getState().stack.at(-1)).toEqual({ name: "log", carId: car.id, kind: "expense", recordId: id });

  cleanup();

  await renderWithApp(<Log carId={car.id} kind="expense" recordId={id} />, db);

  const amount = await screen.findByLabelText("Amount (USD)");

  expect((amount as HTMLInputElement).value).toBe("3");

  expect((screen.getByLabelText("Paid to") as HTMLInputElement).value).toBe("Road");

  fireEvent.change(amount, { target: { value: "4.5" } });

  fireEvent.click(screen.getByText("Save"));

  await waitFor(async () => expect((await records.get(id))?.data).toMatchObject({ amount_minor: 450, vendor: "Road" }));

  expect(await records.list(car.id)).toHaveLength(1);
});

test("history filters by kind and shows each entry's details", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const records = new RecordRepository(db);

  await records.addExpense(car.id, { date: "2026-03-01", category: "tolls", amount_minor: 300, vendor: "Highway Co" });

  await records.addFuel(car.id, { date: "2026-03-02", volume: { value: 40, unit: "l" }, station: "North" });

  await renderWithApp(<History carId={car.id} />, db);

  expect(await screen.findByText("Highway Co")).toBeTruthy();

  expect(screen.getByText(/40 L · North/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Expenses" }));

  expect(screen.queryByText(/North/)).toBeNull();

  expect(screen.getByText("Highway Co")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "All" }));

  expect(screen.getByText(/North/)).toBeTruthy();
});

test("reports for all cars add up every car, by car and over all time", async () => {
  const db = await testDb();

  const cars = new CarRepository(db);

  const a = await cars.create({ make: "Toyota", model: "Corolla", year: 2019 });

  const b = await cars.create({ make: "Kia", model: "Rio", year: 2020 });

  const records = new RecordRepository(db);

  const year = new Date().getFullYear();

  await records.addExpense(a.id, { date: `${year}-01-10`, category: "tolls", amount_minor: 1000 });

  await records.addExpense(b.id, { date: `${year}-02-10`, category: "parking", amount_minor: 2500 });

  await records.addExpense(b.id, { date: `${year - 2}-02-10`, category: "parking", amount_minor: 500 });

  await renderWithApp(<Reports />, db);

  expect(await screen.findByText("$35.00")).toBeTruthy();

  expect(screen.getByText("By car")).toBeTruthy();

  expect(screen.getByText("Kia Rio")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "All time" }));

  expect(await screen.findByText("$40.00")).toBeTruthy();

  expect(screen.getByText("By year")).toBeTruthy();
});
