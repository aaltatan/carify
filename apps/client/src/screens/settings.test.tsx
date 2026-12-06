// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { importBackup } from "../data/backup";
import { saveBackupFile } from "../data/backupFiles";
import { changeCurrency } from "../data/currency";
import { SettingsRepository } from "../data/repositories/settings";
import { useApp } from "../providers/AppProvider";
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

test("export says when the backup is saved", async () => {
  vi.mocked(saveBackupFile).mockResolvedValue(true);

  await renderWithApp(<Settings />, await testDb());

  fireEvent.click(await screen.findByRole("button", { name: "Export backup" }));

  expect(await screen.findByText("Backup saved.")).toBeTruthy();
});

test("export says when the backup could not be saved", async () => {
  vi.mocked(saveBackupFile).mockRejectedValue(new Error("disk full"));

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  await renderWithApp(<Settings />, await testDb());

  fireEvent.click(await screen.findByRole("button", { name: "Export backup" }));

  expect(await screen.findByText("The backup could not be saved.")).toBeTruthy();

  expect(warn).toHaveBeenCalled();

  warn.mockRestore();
});

test("a cancelled export says nothing", async () => {
  vi.mocked(saveBackupFile).mockResolvedValue(false);

  await renderWithApp(<Settings />, await testDb());

  fireEvent.click(await screen.findByRole("button", { name: "Export backup" }));

  await waitFor(() => expect(saveBackupFile).toHaveBeenCalled());

  expect(screen.queryByText("Backup saved.")).toBeNull();
});

function ReloadPrefs() {
  const { reloadPrefs } = useApp();

  return <button onClick={() => void reloadPrefs()}>reload</button>;
}

test("reminder fields follow prefs a sync brought in, unless being edited", async () => {
  const db = await testDb();

  await renderWithApp(
    <>
      <Settings />
      <ReloadPrefs />
    </>,
    db,
  );

  const km = (await screen.findByLabelText("Warn before (km)")) as HTMLInputElement;

  const days = screen.getByLabelText("Warn before (days)") as HTMLInputElement;

  fireEvent.change(days, { target: { value: "45" } });

  await new SettingsRepository(db).set("soon_km", "2500");

  await new SettingsRepository(db).set("soon_days", "60");

  fireEvent.click(screen.getByRole("button", { name: "reload" }));

  await waitFor(() => expect(km.value).toBe("2500"));

  expect(days.value).toBe("45");
});

test("the notification time and days are saved on this device", async () => {
  const db = await testDb();

  await renderWithApp(<Settings />, db);

  fireEvent.change(await screen.findByLabelText("Notify at"), { target: { value: "18:30" } });

  fireEvent.change(screen.getByLabelText("Remind to update the km after (days)"), { target: { value: "0" } });

  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  const settings = new SettingsRepository(db);

  await waitFor(async () => expect(await settings.get("notify_time", "")).toBe("18:30"));

  expect(await settings.get("km_nudge_days", "")).toBe("0");
});
