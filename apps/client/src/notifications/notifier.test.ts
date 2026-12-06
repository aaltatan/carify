import { beforeEach, expect, test, vi } from "vitest";
import { CarRepository } from "../data/repositories/cars";
import { RecordRepository } from "../data/repositories/records";
import { SettingsRepository } from "../data/repositories/settings";
import { testDb } from "../test/render";
import { createNotifier, type Sender } from "./notifier";

function fakeSender(schedules = true) {
  const sender = {
    schedules,
    now: vi.fn<Sender["now"]>(async () => {}),
    schedule: vi.fn<Sender["schedule"]>(async () => {}),
    cancelAll: vi.fn(async () => {}),
  } satisfies Sender;

  return sender;
}

async function overdueCar() {
  const db = await testDb();

  const car = await new CarRepository(db).create({
    make: "Toyota",
    model: "Corolla",
    year: 2019,
    purchase_info: { date: "2020-01-01", price_minor: 0, odometer_at_purchase: { value: 0, unit: "km" } },
  });

  await new RecordRepository(db).addReading(car.id, { date: "2026-06-01", odometer: { value: 200000, unit: "km" } });

  return db;
}

beforeEach(() => vi.useRealTimers());

test("a due item is sent once, and a logged item is not sent again", async () => {
  const db = await overdueCar();

  const sender = fakeSender();

  const notifier = createNotifier({ db, sender, now: () => "2026-06-01T08:00" });

  await notifier.reschedule();

  expect(sender.now.mock.calls.length).toBeGreaterThan(0);

  expect(sender.now.mock.calls[0][0].status).toBe("overdue");

  sender.now.mockClear();

  await notifier.reschedule();

  expect(sender.now).not.toHaveBeenCalled();

  expect(sender.cancelAll).toHaveBeenCalledTimes(2);
});

test("a future date is scheduled at 09:00", async () => {
  const db = await testDb();

  await new CarRepository(db).create({
    make: "Toyota",
    model: "Corolla",
    year: 2019,
    insurance_and_registration: { registration_expiry_date: "2026-09-10" },
  });

  const sender = fakeSender();

  await createNotifier({ db, sender, now: () => "2026-06-01T08:00" }).reschedule();

  const at = sender.schedule.mock.calls.map(([, when]) => when);

  expect(at).toContain("2026-08-11T09:00");

  expect(at).toContain("2026-09-10T09:00");
});

test("where scheduling is not possible, a future date is not logged, so it shows when due", async () => {
  const db = await testDb();

  await new CarRepository(db).create({
    make: "Toyota",
    model: "Corolla",
    year: 2019,
    insurance_and_registration: { registration_expiry_date: "2026-09-10" },
  });

  const sender = fakeSender(false);

  await createNotifier({ db, sender, now: () => "2026-06-01T08:00" }).reschedule();

  expect(sender.schedule).not.toHaveBeenCalled();

  await createNotifier({ db, sender, now: () => "2026-09-10T10:00" }).reschedule();

  expect(sender.now.mock.calls.map(([n]) => n.status)).toContain("overdue");
});

test("two reschedules at once send each notice only once", async () => {
  const db = await overdueCar();

  const sender = fakeSender();

  const notifier = createNotifier({ db, sender, now: () => "2026-06-01T08:00" });

  await Promise.all([notifier.reschedule(), notifier.reschedule()]);

  const keys = sender.now.mock.calls.map(([n]) => n.key);

  expect(keys.length).toBeGreaterThan(0);

  expect(keys.length).toBe(new Set(keys).size);
});

test("archived cars are not notified", async () => {
  const db = await testDb();

  const cars = new CarRepository(db);

  const car = await cars.create({ make: "Old", model: "Car", year: 1990, purchase_info: { date: "2000-01-01", price_minor: 0 } });

  await cars.archive(car.id);

  const sender = fakeSender();

  await createNotifier({ db, sender, now: () => "2026-06-01T08:00" }).reschedule();

  expect(sender.now).not.toHaveBeenCalled();

  expect(sender.schedule).not.toHaveBeenCalled();
});

test("a car with km items is nudged after the chosen days without a reading, at the chosen time", async () => {
  const db = await testDb();

  await new CarRepository(db).create({ make: "Toyota", model: "Corolla", year: 2019 });

  const car = (await new CarRepository(db).list())[0];

  await new RecordRepository(db).addReading(car.id, { date: "2026-05-01", odometer: { value: 1000, unit: "km" } });

  const settings = new SettingsRepository(db);

  await settings.set("km_nudge_days", "45");

  await settings.set("notify_time", "07:15");

  const sender = fakeSender();

  await createNotifier({ db, sender, now: () => "2026-06-01T08:00" }).reschedule();

  const nudge = sender.schedule.mock.calls.find(([n]) => n.plain);

  expect(nudge?.[1]).toBe("2026-06-15T07:15");

  await settings.set("km_nudge_days", "0");

  sender.schedule.mockClear();

  await createNotifier({ db, sender, now: () => "2026-06-01T08:00" }).reschedule();

  expect(sender.schedule.mock.calls.some(([n]) => n.plain)).toBe(false);
});
