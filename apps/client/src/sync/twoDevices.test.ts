import { expect, it } from "vitest";
import { migrate } from "../data/migrations";
import { CarRepository } from "../data/repositories/cars";
import { RecordRepository } from "../data/repositories/records";
import { openTestDb } from "../data/testDb";
import { createClock } from "../lib/hlc";
import { createEngine } from "./engine";
import { createSqliteStore } from "./store";
import { memoryTransport } from "./transport/transport";

it("two devices converge", async () => {
  const cloud = memoryTransport();

  let time = 1_000_000;

  const device = async (id: string) => {
    const db = await openTestDb();

    await migrate(db);

    const engine = createEngine({
      transport: cloud,
      store: createSqliteStore(db),
      clock: createClock(id, () => time),
      deviceId: id,
      deviceName: id,
      platform: "test",
      now: () => time,
    });

    return { db, engine, cars: new CarRepository(db), records: new RecordRepository(db) };
  };

  const a = await device("019a0000-0000-7000-8000-00000000000a");

  const b = await device("019a0000-0000-7000-8000-00000000000b");

  // Runs one device's round at a time, with the clock moving on, as the app does.
  const sync = async (d: typeof a) => {
    time += 1_000;

    await d.engine.sync();
  };

  const car = await a.cars.create({ make: "Toyota", model: "Corolla", year: 2019 });

  const id = await a.records.addFuel(car.id, {
    date: "2026-01-01",
    volume: { value: 40, unit: "l" },
    odometer: { value: 12_000, unit: "km" },
    total_price_minor: 5_000,
  });

  await sync(a);

  await sync(b);

  expect((await b.records.list(car.id)).map((r) => r.id)).toEqual([id]);

  await b.cars.update(car.id, { nickname: "Daily" });

  await b.records.softDelete(id);

  await sync(b);

  await sync(a);

  const dump = async (d: typeof a) => ({
    cars: await d.db.getAllAsync("SELECT * FROM cars ORDER BY id", []),
    records: await d.db.getAllAsync("SELECT * FROM records ORDER BY id", []),
  });

  expect(await dump(a)).toEqual(await dump(b));

  expect((await a.cars.get(car.id))?.profile.nickname).toBe("Daily");

  expect(await a.records.list(car.id)).toEqual([]);
});
