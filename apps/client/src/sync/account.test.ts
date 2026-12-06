import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, test, vi } from "vitest";
import type { Db } from "../data/db";
import { testDb } from "../test/render";
import { accessToken, isSignedIn, loadAccount, signIn, signOut, useAccount } from "./account";
import { readKey, writeKey } from "./store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

/** An unsigned ID token carrying these claims (only the middle part is read). */
const idToken = (claims: object) => `x.${btoa(JSON.stringify(claims)).replace(/=+$/, "")}.y`;

const rust = (replies: Record<string, unknown>) =>
  vi.mocked(invoke).mockImplementation(async (command: string) => {
    const reply = replies[command];

    if (reply instanceof Error) {
      throw reply.message;
    }

    return reply;
  });

let db: Db;

beforeEach(async () => {
  vi.mocked(invoke).mockReset();

  useAccount.setState({ configured: true, account: null });

  db = await testDb();
});

test("signing in shows the account and makes isSignedIn true", async () => {
  rust({ auth_sign_in: idToken({ sub: "a1", email: "me@example.com" }) });

  expect(isSignedIn()).toBe(false);

  await signIn(db);

  expect(isSignedIn()).toBe(true);

  expect(useAccount.getState().account).toEqual({ id: "a1", name: "me@example.com" });

  const [, args] = vi.mocked(invoke).mock.calls[0];

  expect(args).toMatchObject({ challenge: expect.any(String), verifier: expect.any(String), state: expect.any(String) });
});

test("the same account again keeps the sync state; another account starts afresh", async () => {
  rust({ auth_sign_in: idToken({ sub: "a1", email: "me@example.com" }), auth_sign_out: undefined });

  await signIn(db);

  await writeKey(db, "state", "{}");

  await signOut();

  await signIn(db);

  expect(await readKey(db, "state")).toBe("{}");

  rust({ auth_sign_in: idToken({ sub: "b2", name: "Other" }) });

  await signIn(db);

  expect(await readKey(db, "state")).toBeNull();

  expect(useAccount.getState().account).toEqual({ id: "b2", name: "Other" });
});

test("signing out keeps the data and forgets the encryption key", async () => {
  rust({ auth_sign_in: idToken({ sub: "a1" }), auth_sign_out: undefined });

  await signIn(db);

  await db.runAsync("INSERT INTO sync_entities (id, type, hlc, deleted, doc) VALUES ('e', 'car', 'h', 0, '{}')", []);

  await signOut();

  expect(isSignedIn()).toBe(false);

  expect(await db.getAllAsync("SELECT id FROM sync_entities", [])).toEqual([{ id: "e" }]);

  expect(invoke).toHaveBeenCalledWith("crypto_forget");
});

test("a failed sign-out still forgets the encryption key and shows signed out", async () => {
  rust({ auth_sign_in: idToken({ sub: "a1" }), auth_sign_out: new Error("store unavailable") });

  await signIn(db);

  await expect(signOut()).rejects.toBe("store unavailable");

  expect(invoke).toHaveBeenCalledWith("crypto_forget");

  expect(isSignedIn()).toBe(false);
});

test("on start, the account shows only while Rust still holds a sign-in", async () => {
  await writeKey(db, "account", JSON.stringify({ id: "a1", name: "me@example.com" }));

  rust({ auth_configured: true, auth_signed_in: true });

  await loadAccount(db);

  expect(useAccount.getState()).toEqual({ configured: true, account: { id: "a1", name: "me@example.com" } });

  rust({ auth_configured: false, auth_signed_in: false });

  await loadAccount(db);

  expect(useAccount.getState()).toEqual({ configured: false, account: null });
});

test("a token request that finds the sign-in gone shows signed out", async () => {
  useAccount.setState({ account: { id: "a1", name: "" } });

  rust({ auth_token: new Error("signed_out") });

  await expect(accessToken(false)).rejects.toBe("signed_out");

  expect(isSignedIn()).toBe(false);
});
