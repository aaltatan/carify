// @vitest-environment jsdom
import { invoke } from "@tauri-apps/api/core";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { encryptionChanged } from "../sync/loop";
import { readKeyring } from "../sync/store";
import { renderWithApp, testDb } from "../test/render";
import { EncryptionSection } from "./EncryptionSection";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

vi.mock("../sync/loop", async (original) => ({
  ...(await original<typeof import("../sync/loop")>()),
  encryptionChanged: vi.fn(async () => {}),
}));

/** Rust's answers per command; an Error rejects with its message, as Tauri commands do. */
const rust = (replies: Record<string, unknown>) =>
  vi.mocked(invoke).mockImplementation(async (command: string) => {
    const reply = replies[command];

    if (reply instanceof Error) {
      throw reply.message;
    }

    return reply;
  });

beforeEach(() => {
  vi.mocked(invoke).mockReset();

  vi.mocked(encryptionChanged).mockClear();
});

afterEach(cleanup);

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("turning encryption on checks the passphrase, saves the keyring and re-sends everything", async () => {
  const replies: Record<string, unknown> = { crypto_status: "off", crypto_wrap: '{"v":1}' };

  rust(replies);

  const db = await testDb();

  await renderWithApp(<EncryptionSection />, db);

  await screen.findByLabelText("Passphrase");

  type("Passphrase", "short");

  fireEvent.click(screen.getByRole("button", { name: "Turn on encryption" }));

  expect((await screen.findByRole("alert")).textContent).toBe("Use at least 8 characters.");

  type("Passphrase", "correct horse");

  type("Passphrase again", "correct hose");

  fireEvent.click(screen.getByRole("button", { name: "Turn on encryption" }));

  expect((await screen.findByRole("alert")).textContent).toBe("The two passphrases don't match.");

  expect(invoke).not.toHaveBeenCalledWith("crypto_wrap", expect.anything());

  type("Passphrase again", "correct horse");

  replies.crypto_status = "ready";

  fireEvent.click(screen.getByRole("button", { name: "Turn on encryption" }));

  expect(await screen.findByText("On: Google Drive only gets encrypted data.")).toBeTruthy();

  expect(invoke).toHaveBeenCalledWith("crypto_wrap", { passphrase: "correct horse" });

  expect(await readKeyring(db)).toBe('{"v":1}');

  expect(encryptionChanged).toHaveBeenCalledWith(db);
});

test("a locked device asks for the passphrase and says when it is wrong", async () => {
  rust({ crypto_status: "locked", crypto_unlock: new Error("wrong_passphrase") });

  const db = await testDb();

  await db.runAsync("INSERT INTO sync_state (key, value) VALUES ('keyring', 'K1')", []);

  await renderWithApp(<EncryptionSection />, db);

  await screen.findByText(/Enter the passphrase you chose/);

  type("Passphrase", "wrong horse");

  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

  expect((await screen.findByRole("alert")).textContent).toBe("That passphrase isn't right.");

  expect(invoke).toHaveBeenCalledWith("crypto_unlock", { passphrase: "wrong horse", keyring: "K1" });

  expect(encryptionChanged).not.toHaveBeenCalled();
});
