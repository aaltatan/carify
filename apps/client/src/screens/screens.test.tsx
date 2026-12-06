// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { Shell } from "../app/Shell";
import { useNav } from "../app/nav";
import { CarRepository } from "../data/repositories/cars";
import { MaintenanceRepository } from "../data/repositories/maintenance";
import { RecordRepository } from "../data/repositories/records";
import { today } from "../domain/dates";
import { renderWithApp, testDb } from "../test/render";
import { CarHome } from "./CarHome";
import { Garage } from "./Garage";
import { Log } from "./Log";
import { Maintenance } from "./Maintenance";
import { NewCar } from "./NewCar";
import { Profile } from "./Profile";

beforeEach(() => useNav.setState({ stack: [{ name: "garage" }] }));

afterEach(cleanup);

const top = () => useNav.getState().stack.at(-1);

const purchase = { date: "2015-01-01", price_minor: 0, odometer_at_purchase: { value: 0, unit: "km" } };

test("the garage lists every car with its due count and opens one", async () => {
  const db = await testDb();

  const cars = new CarRepository(db);

  const old = await cars.create({ make: "Toyota", model: "Corolla", year: 2010, nickname: "Old faithful", purchase_info: purchase });

  await new RecordRepository(db).addReading(old.id, { date: "2026-01-01", odometer: { value: 250000, unit: "km" } });

  await cars.create({ make: "Kia", model: "Picanto", year: 2026 });

  await renderWithApp(<Garage />, db);

  expect(await screen.findByText("Old faithful")).toBeTruthy();

  expect(screen.getByText("Kia Picanto")).toBeTruthy();

  expect(screen.getByText("22 items due")).toBeTruthy();

  fireEvent.click(screen.getByText("Old faithful"));

  expect(top()).toEqual({ name: "car", carId: old.id });
});

test("an empty garage invites the first car", async () => {
  await renderWithApp(<Garage />, await testDb());

  expect(await screen.findByText(/No cars yet/)).toBeTruthy();

  fireEvent.click(screen.getByText("Add car"));

  expect(top()).toEqual({ name: "newCar" });
});

test("adding a car lists it in the garage", async () => {
  const db = await testDb();

  await renderWithApp(<NewCar />, db);

  fireEvent.change(await screen.findByLabelText("Make"), { target: { value: "Kia" } });

  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "Rio" } });

  fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2020" } });

  fireEvent.click(screen.getByText("Save"));

  await waitFor(() => expect(top()?.name).toBe("car"));

  // Back from the new car leads to the garage, also on a phone where there is no sidebar.
  expect(useNav.getState().stack.map((s) => s.name)).toEqual(["garage", "car"]);

  expect((await new CarRepository(db).list()).map((c) => c.profile.model)).toEqual(["Rio"]);

  cleanup();

  await renderWithApp(<Garage />, db);

  expect(await screen.findByText("Kia Rio")).toBeTruthy();
});

test("a used car's unknown items lead to the purchase service, which anchors what it covers", async () => {
  const db = await testDb();

  const bought = { date: "2026-01-01", price_minor: 0, status: "used", odometer_at_purchase: { value: 100000, unit: "km" } };

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2015, purchase_info: bought });

  await renderWithApp(<Maintenance carId={car.id} />, db);

  expect((await screen.findAllByText("Unknown")).length).toBe(22);

  fireEvent.click(screen.getByText("Service at purchase"));

  const prefill = { date: "2026-01-01", odometer: { value: 100000, unit: "km" } };

  await waitFor(() => expect(top()).toEqual({ name: "log", carId: car.id, kind: "service", atPurchase: prefill }));

  cleanup();

  await renderWithApp(<Log carId={car.id} kind="service" atPurchase={prefill} />, db);

  fireEvent.click(await screen.findByText("Select all"));

  fireEvent.click(screen.getByText("Save"));

  await waitFor(async () => {
    const due = await new MaintenanceRepository(db).dueList(car.id, "2026-01-02");

    expect(due.find((i) => i.service_type === "oil_change")).toMatchObject({ status: "ok", dueKm: 110000 });

    expect(due.some((i) => i.status === "unknown")).toBe(false);
  });
});

test("car home shows the reading, what is due and this month spending", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2010, purchase_info: purchase });

  const records = new RecordRepository(db);

  await records.addReading(car.id, { date: "2025-01-01", odometer: { value: 250000, unit: "km" } });

  await records.addExpense(car.id, { date: today(), category: "parking", amount_minor: 1250 });

  await renderWithApp(<CarHome carId={car.id} />, db);

  expect(await screen.findByText("250,000 km")).toBeTruthy();

  expect(screen.getAllByText("Overdue").length).toBeGreaterThan(0);

  expect(screen.getByText("Oil and oil filter")).toBeTruthy();

  expect(screen.getByText("$12.50")).toBeTruthy();

  fireEvent.click(screen.getByText("Fuel"));

  expect(top()).toEqual({ name: "log", carId: car.id, kind: "fuel" });
});

test("archiving asks first, hides the car, and the garage restores it", async () => {
  const db = await testDb();

  const cars = new CarRepository(db);

  const car = await cars.create({ make: "Toyota", model: "Corolla", year: 2019 });

  await renderWithApp(<Profile carId={car.id} />, db);

  fireEvent.click(await screen.findByText("Archive car"));

  fireEvent.click(screen.getByText("Cancel"));

  expect((await cars.get(car.id))?.archived_at).toBeNull();

  fireEvent.click(screen.getByText("Archive car"));

  fireEvent.click(screen.getByText("Archive car"));

  await waitFor(async () => expect((await cars.get(car.id))?.archived_at).not.toBeNull());

  expect(top()).toEqual({ name: "garage" });

  cleanup();

  await renderWithApp(<Garage />, db);

  expect(screen.queryByText("Toyota Corolla")).toBeNull();

  fireEvent.click(await screen.findByText(/^Archived cars/));

  expect(await screen.findByText("Toyota Corolla")).toBeTruthy();

  fireEvent.click(screen.getByText("Restore"));

  await waitFor(async () => expect((await cars.get(car.id))?.archived_at).toBeNull());
});

test("garage top bar opens settings", async () => {
  await renderWithApp(<Shell />, await testDb());

  fireEvent.click(await screen.findByLabelText("Settings"));

  expect(top()).toEqual({ name: "settings" });
});

test("the top bar of a car shows the car's name", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2010, nickname: "Old faithful" });

  useNav.setState({ stack: [{ name: "garage" }, { name: "car", carId: car.id }] });

  const { container } = await renderWithApp(<Shell />, db);

  const title = () => container.querySelector("header h1")?.textContent;

  await waitFor(() => expect(title()).toBe("Old faithful"));
});

test("a timed reminder is added on chosen weekdays, shows as due at its time and is cleared with Done", async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const maintenance = new MaintenanceRepository(db);

  await renderWithApp(<Maintenance carId={car.id} />, db);

  fireEvent.click(await screen.findByText("Add item"));

  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Tire pressure" } });

  fireEvent.change(screen.getByLabelText("Schedule"), { target: { value: "timed" } });

  fireEvent.change(screen.getByLabelText("Time"), { target: { value: "07:30" } });

  // Today's weekday starts selected; adding the others makes it every day of the week.
  for (const day of screen.getAllByRole("button", { pressed: false })) {
    fireEvent.click(day);
  }

  fireEvent.click(screen.getByText("Add"));

  await waitFor(async () => {
    const item = (await maintenance.list(car.id)).find((i) => i.name === "Tire pressure");

    expect(item?.schedule).toMatchObject({ unit: "week", every: 1, time: "07:30", weekdays: [0, 1, 2, 3, 4, 5, 6] });
  });

  cleanup();

  // Due: a daily reminder at midnight, on an item made before today.
  const id = await maintenance.add(car.id, {
    service_type: "other",
    name: "Washer fluid",
    interval_km: null,
    interval_months: null,
    schedule: { unit: "day", every: 1, from: "2026-01-01", time: "00:00" },
  });

  await db.runAsync("UPDATE maintenance_items SET created_at = ? WHERE id = ?", ["2026-01-01T00:00:00.000Z", id]);

  await renderWithApp(<CarHome carId={car.id} />, db);

  expect(await screen.findByText("Washer fluid")).toBeTruthy();

  fireEvent.click(screen.getByText("Done"));

  await waitFor(() => expect(screen.queryByText("Washer fluid")).toBeNull());

  expect((await maintenance.get(id))?.done_at).not.toBeNull();
});
