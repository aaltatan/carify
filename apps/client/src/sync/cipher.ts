import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import type { Db } from "../data/db";
import type { Cipher } from "./engine";
import { readKeyring, saveKeyring } from "./store";

const Status = z.enum(["off", "ready", "locked"]);

const Texts = z.array(z.string());

/** The sync engine's cipher: the crypto and the key stay in Rust (src-tauri/src/crypto.rs). */
export const rustCipher = (db: Db): Cipher => ({
  status: async () => Status.parse(await invoke("crypto_status", { keyring: await readKeyring(db) })),
  encrypt: async (items) => Texts.parse(await invoke("crypto_encrypt", { items })),
  decrypt: async (items) => Texts.parse(await invoke("crypto_decrypt", { items })),
});

/** Turns encryption on with this passphrase (or sets a new one, keeping the same key). */
export async function setPassphrase(db: Db, passphrase: string) {
  await saveKeyring(db, z.string().parse(await invoke("crypto_wrap", { passphrase })));
}

/** Gets the key from the synced keyring. Rejects with "wrong_passphrase". */
export async function unlock(db: Db, passphrase: string) {
  const keyring = await readKeyring(db);

  if (keyring) {
    await invoke("crypto_unlock", { passphrase, keyring });
  }
}

/** On sign-out: this device forgets the key. */
export function forgetKey() {
  return invoke("crypto_forget");
}
