import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { create } from "zustand";
import type { Db } from "../data/db";
import { forgetKey } from "./cipher";
import { readKey, resetSyncState, writeKey } from "./store";

// Rust (auth.rs) holds the tokens; this side only knows whether, and as whom, the device is signed in.

const Account = z.object({ id: z.string(), name: z.string() });

type Account = z.infer<typeof Account>;

/** `configured` is false when this build has no Google client (src-tauri/.env was missing). */
export const useAccount = create<{ configured: boolean; account: Account | null }>(() => ({
  configured: true,
  account: null,
}));

/** Synchronous, so screens can call it while rendering (subscribe with `useAccount` to re-render). */
export const isSignedIn = () => useAccount.getState().account !== null;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const random = (n: number) => base64url(crypto.getRandomValues(new Uint8Array(n)));

/** The ID token's claims we use: a stable account id and something to show. */
const Claims = z.object({
  sub: z.string(),
  email: z.string().optional(),
  name: z.string().optional(),
});

function readIdToken(idToken: string): Account {
  const part = idToken.split(".")[1] ?? "";

  const json = new TextDecoder().decode(
    Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
  );

  const claims = Claims.parse(JSON.parse(json));

  return { id: claims.sub, name: claims.email ?? claims.name ?? "" };
}

/** The account this device last synced with; kept after sign-out so signing in again resumes. */
async function lastAccount(db: Db): Promise<Account | null> {
  const text = await readKey(db, "account");

  return text === null ? null : Account.parse(JSON.parse(text));
}

/** On start: whether this build can sign in, and whether Rust still holds a sign-in. */
export async function loadAccount(db: Db) {
  const configured = z.boolean().parse(await invoke("auth_configured"));

  const signedIn = z.boolean().parse(await invoke("auth_signed_in"));

  useAccount.setState({ configured, account: signedIn ? await lastAccount(db) : null });
}

/** Opens the browser for Google sign-in (PKCE) and remembers which account this device uses. */
export async function signIn(db: Db) {
  const verifier = random(32);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));

  const challenge = base64url(new Uint8Array(digest));

  const idToken = z.string().parse(await invoke("auth_sign_in", { challenge, verifier, state: random(16) }));

  const account = readIdToken(idToken);

  // Another account's Drive is a different cloud copy: start its sync from scratch (local data uploads to it).
  if (account.id !== (await lastAccount(db))?.id) {
    await resetSyncState(db);
  }

  await writeKey(db, "account", JSON.stringify(account));

  useAccount.setState({ account });
}

/** Forgets the tokens and the encryption key. The data stays here; signing in again with the same account resumes sync. */
export async function signOut() {
  try {
    await invoke("auth_sign_out");
  } finally {
    useAccount.setState({ account: null });

    await forgetKey();
  }
}

/** A valid access token for Google Drive; `force` after a 401. */
export async function accessToken(force: boolean): Promise<string> {
  try {
    return z.string().parse(await invoke("auth_token", { force }));
  } catch (e) {
    // Rust found the refresh token expired or revoked and dropped it.
    if (e === "signed_out") {
      useAccount.setState({ account: null });
    }

    throw e;
  }
}
