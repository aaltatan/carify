import { fetch } from "@tauri-apps/plugin-http";
import { error as logError } from "@tauri-apps/plugin-log";
import { create } from "zustand";
import type { Db } from "../data/db";
import { createClock } from "../lib/hlc";
import { accessToken, isSignedIn } from "./account";
import { rustCipher } from "./cipher";
import { createEngine } from "./engine";
import { createSqliteStore, deviceId, newestHlc } from "./store";
import { googleDriveTransport } from "./transport/gdrive";
import { RetryLater } from "./transport/transport";

// The one sync loop on this device. Rounds never overlap: a request during a round runs right after it.

export type SyncStatus = {
  state: "off" | "idle" | "syncing" | "error";
  lastSyncAt: number | null;
  /** Shown to the user as is; "signed_out", "not_configured" and "locked" get their own messages. */
  error: string | null;
  /** This device's clock is more than 2 minutes off Google's. */
  clockOff: boolean;
};

export const useSyncStatus = create<SyncStatus>(() => ({
  state: "off",
  lastSyncAt: null,
  error: null,
  clockOff: false,
}));

const POLL_MS = 30_000;

const MAX_BACKOFF_MS = 5 * 60_000;

/** Local edits are collected for this long before uploading. */
const PUSH_DELAY_MS = 1_500;

const isMobile = /Android/i.test(navigator.userAgent);

let engine: ReturnType<typeof createEngine> | null = null;

let applied: () => void = () => {};

let timer: ReturnType<typeof setTimeout> | undefined;

let running = false;

let again = false;

let failures = 0;

/** Encryption was turned on or unlocked: the next round re-queues everything before it uploads. */
let reencrypt = false;

function schedule(ms: number) {
  clearTimeout(timer);

  if (engine) {
    timer = setTimeout(() => void run(), ms);
  }
}

async function run() {
  if (!engine) {
    return;
  }

  if (running) {
    again = true;

    return;
  }

  running = true;

  useSyncStatus.setState({ state: "syncing" });

  let next = POLL_MS;

  try {
    // Inside a round, so a concurrent upload's `sent` can't drop the encrypted copies queued here.
    if (reencrypt) {
      await engine.encryptAll();

      reencrypt = false;
    }

    const { pulled } = await engine.sync();

    failures = 0;

    useSyncStatus.setState({ state: "idle", lastSyncAt: Date.now(), error: null });

    if (pulled > 0) {
      applied();
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);

    // Waits for the user: signing in again, setting up the app, or the encryption passphrase.
    if (message === "signed_out" || message === "not_configured" || message === "locked") {
      running = false;

      stop();

      useSyncStatus.setState({ error: message });

      return;
    }

    // A local edit landed mid-round (engine's LocalEditRaced; matched by message like the cases above):
    // go again at once, so its next round records the edit. Not a failure.
    if (message === "local_edit_raced") {
      again = true;
    } else {
      failures++;

      // Offline or failing: back off to at most 5 minutes; Drive's Retry-After always wins.
      next = e instanceof RetryLater ? e.seconds * 1000 : Math.min(POLL_MS * 2 ** failures, MAX_BACKOFF_MS);

      useSyncStatus.setState({ state: "error", error: message });

      void logError(`Sync failed: ${message}`);
    }
  }

  running = false;

  if (again) {
    again = false;

    next = 0;
  }

  schedule(next);
}

/**
 * Starts syncing if this device is signed in; safe to call again (after sign-in).
 * `onApplied` runs after a round brought in other devices' changes.
 */
export async function startSync(db: Db, onApplied: () => void) {
  applied = onApplied;

  if (engine || !isSignedIn()) {
    return;
  }

  const id = await deviceId(db);

  const clock = createClock(id);

  const newest = await newestHlc(db);

  // Another start finished while this one was reading.
  if (engine) {
    return;
  }

  if (newest) {
    clock.see(newest);
  }

  engine = createEngine({
    transport: googleDriveTransport({
      fetch,
      token: accessToken,
      onSkew: (ms) => useSyncStatus.setState({ clockOff: Math.abs(ms) > 2 * 60_000 }),
    }),
    store: createSqliteStore(db),
    cipher: rustCipher(db),
    clock,
    deviceId: id,
    deviceName: isMobile ? "Android" : "Windows",
    platform: isMobile ? "android" : "windows",
  });

  failures = 0;

  useSyncStatus.setState({ error: null });

  schedule(0);
}

/** After turning encryption on or unlocking it here: send everything again, encrypted. */
export async function encryptionChanged(db: Db) {
  await startSync(db, applied);

  reencrypt = true;

  syncNow();
}

export function stop() {
  clearTimeout(timer);

  engine = null;

  again = false;

  useSyncStatus.setState({ state: "off" });
}

function request(ms: number) {
  // A round is already running: go again right after it, or its end would push this one back to the poll.
  if (running) {
    again = true;

    return;
  }

  schedule(ms);
}

/** After a local edit: upload once the burst of edits is over. */
export function syncSoon() {
  request(PUSH_DELAY_MS);
}

export function syncNow() {
  request(0);
}
