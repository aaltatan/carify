// @vitest-environment jsdom
import { StrictMode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Db } from "../data/db";
import "../i18n";
import { AppProvider } from "./AppProvider";

afterEach(cleanup);

/** A Db that is already at a far-future schema version, so migrate() does nothing but read it. */
function stubDb(getFirst: Db["getFirstAsync"]): Db {
  return {
    execAsync: async () => {},
    runAsync: async () => ({ changes: 0 }),
    getAllAsync: async () => [],
    getFirstAsync: getFirst,
    withTransactionAsync: async (task) => task(stubDb(getFirst)),
  };
}

test("AppProvider shows the open-failed message when migrate throws", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});

  const db = stubDb(() => Promise.reject(new Error("disk full")));

  render(
    <AppProvider db={db}>
      <p>ready</p>
    </AppProvider>,
  );

  expect(await screen.findByRole("alert")).toBeTruthy();

  expect(screen.getByText("Carify could not open its database.")).toBeTruthy();

  expect(screen.getByText("disk full")).toBeTruthy();
});

test("AppProvider under StrictMode migrates an injected db once", async () => {
  const versionReads = vi.fn();

  const db = stubDb((async (sql: string) => {
    if (sql.includes("user_version")) {
      versionReads();

      return { user_version: 999 };
    }

    return null;
  }) as Db["getFirstAsync"]);

  render(
    <StrictMode>
      <AppProvider db={db}>
        <p>ready</p>
      </AppProvider>
    </StrictMode>,
  );

  await waitFor(() => expect(screen.getByText("ready")).toBeTruthy());

  expect(versionReads).toHaveBeenCalledTimes(1);
});
