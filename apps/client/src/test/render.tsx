import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { Db } from "../data/db";
import { migrate } from "../data/migrations";
import { openTestDb } from "../data/testDb";
import { applyLanguage } from "../i18n";
import type { Notifier } from "../notifications/notifier";
import { AppProvider } from "../providers/AppProvider";

export async function testDb(): Promise<Db> {
  const db = await openTestDb();

  await migrate(db);

  return db;
}

const quiet: Notifier = { reschedule: async () => {} };

export async function renderWithApp(ui: ReactElement, db: Db, notifier: Notifier = quiet) {
  await applyLanguage("en");

  return render(<AppProvider db={db} notifier={notifier}>{ui}</AppProvider>);
}
