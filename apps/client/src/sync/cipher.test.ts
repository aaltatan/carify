import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, test, vi } from "vitest";
import type { Db } from "../data/db";
import { testDb } from "../test/render";
import { forgetKey, rustCipher, setPassphrase, unlock } from "./cipher";
import { readKeyring, saveKeyring } from "./store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

let db: Db;

beforeEach(async () => {
  vi.mocked(invoke).mockReset();

  db = await testDb();
});

test("status asks Rust about the keyring this device holds", async () => {
  vi.mocked(invoke).mockResolvedValue("off");

  expect(await rustCipher(db).status()).toBe("off");

  expect(invoke).toHaveBeenLastCalledWith("crypto_status", { keyring: null });

  await saveKeyring(db, "K1");

  vi.mocked(invoke).mockResolvedValue("locked");

  expect(await rustCipher(db).status()).toBe("locked");

  expect(invoke).toHaveBeenLastCalledWith("crypto_status", { keyring: "K1" });
});

test("a reply from Rust that isn't a status is rejected", async () => {
  vi.mocked(invoke).mockResolvedValue("maybe");

  await expect(rustCipher(db).status()).rejects.toThrow();
});

test("setting a passphrase saves the keyring Rust wraps; unlocking sends it back", async () => {
  vi.mocked(invoke).mockResolvedValue("K2");

  await setPassphrase(db, "correct horse");

  expect(invoke).toHaveBeenLastCalledWith("crypto_wrap", { passphrase: "correct horse" });

  expect(await readKeyring(db)).toBe("K2");

  vi.mocked(invoke).mockResolvedValue(undefined);

  await unlock(db, "correct horse");

  expect(invoke).toHaveBeenLastCalledWith("crypto_unlock", { passphrase: "correct horse", keyring: "K2" });

  await forgetKey();

  expect(invoke).toHaveBeenLastCalledWith("crypto_forget");
});
