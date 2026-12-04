// @vitest-environment jsdom
import { expect, test } from "vitest";
import { migrate } from "./migrations";
import { openTestDb } from "./testDb";

test("the test database opens under jsdom", async () => {
  const db = await openTestDb();

  await migrate(db);

  expect(await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM cars", [])).toEqual({ n: 0 });
});
