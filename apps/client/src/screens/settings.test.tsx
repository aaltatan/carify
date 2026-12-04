// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { importBackup } from "../data/backup";
import { changeCurrency } from "../data/currency";
import { isSignedIn } from "../sync/account";
import { renderWithApp, testDb } from "../test/render";
import { Settings } from "./Settings";

vi.mock("../sync/account", async (original) => ({ ...(await original<object>()), isSignedIn: vi.fn(() => false) }));

vi.mock("../data/backupFiles", () => ({ saveBackupFile: vi.fn(), openBackupFile: vi.fn(async () => ({})) }));

vi.mock("../data/backup", async (original) => ({ ...(await original<object>()), importBackup: vi.fn() }));

vi.mock("../data/currency", () => ({ changeCurrency: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

afterEach(cleanup);

test("import is refused while signed in", async () => {
  vi.mocked(isSignedIn).mockReturnValue(true);

  await renderWithApp(<Settings />, await testDb());

  const button = (await screen.findByRole("button", { name: "Import backup" })) as HTMLButtonElement;

  expect(button.disabled).toBe(true);

  expect(screen.getByText("Sign out of sync to import a backup.")).toBeTruthy();

  fireEvent.click(button);

  expect(importBackup).not.toHaveBeenCalled();
});

test("currency is locked while signed in", async () => {
  vi.mocked(isSignedIn).mockReturnValue(true);

  await renderWithApp(<Settings />, await testDb());

  const field = (await screen.findByLabelText("Currency")) as HTMLInputElement;

  expect(field.disabled).toBe(true);

  expect(screen.getByText("Sign out of sync to change the currency.")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeTruthy());

  expect(changeCurrency).not.toHaveBeenCalled();
});

test("signed out, a new currency is saved through changeCurrency", async () => {
  vi.mocked(isSignedIn).mockReturnValue(false);

  await renderWithApp(<Settings />, await testDb());

  fireEvent.change(await screen.findByLabelText("Currency"), { target: { value: "jod" } });

  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(changeCurrency).toHaveBeenCalledWith(expect.anything(), "USD", "JOD"));
});
