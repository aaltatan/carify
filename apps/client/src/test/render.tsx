import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { Db } from "../data/db";
import { migrate } from "../data/migrations";
import { openTestDb } from "../data/testDb";
import { applyLanguage } from "../i18n";
import { AppProvider } from "../providers/AppProvider";

export async function testDb(): Promise<Db> {
  const db = await openTestDb();

  await migrate(db);

  return db;
}

export async function renderWithApp(ui: ReactElement, db: Db) {
  await applyLanguage("en");

  return render(<AppProvider db={db}>{ui}</AppProvider>);
}
