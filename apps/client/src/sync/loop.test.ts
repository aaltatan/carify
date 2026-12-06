import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { testDb } from "../test/render";
import { isSignedIn } from "./account";
import { createEngine } from "./engine";
import { encryptionChanged, startSync, stop, syncNow, syncSoon, useSyncStatus } from "./loop";
import { RetryLater } from "./transport/transport";

vi.mock("@tauri-apps/plugin-http", () => ({ fetch: vi.fn() }));

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));

vi.mock("./account", () => ({ isSignedIn: vi.fn(() => true), accessToken: vi.fn() }));

vi.mock("./engine", () => ({ createEngine: vi.fn() }));

const sync = vi.fn<() => Promise<{ pulled: number }>>();

const onApplied = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();

  sync.mockReset().mockResolvedValue({ pulled: 0 });

  onApplied.mockReset();

  vi.mocked(isSignedIn).mockReturnValue(true);

  vi.mocked(createEngine).mockReturnValue({ sync } as unknown as ReturnType<typeof createEngine>);
});

afterEach(() => {
  stop();

  vi.useRealTimers();
});

const start = async () => {
  await startSync(await testDb(), onApplied);

  await vi.advanceTimersByTimeAsync(0);
};

test("does nothing while signed out", async () => {
  vi.mocked(isSignedIn).mockReturnValue(false);

  await start();

  expect(createEngine).not.toHaveBeenCalled();

  expect(sync).not.toHaveBeenCalled();
});

test("syncs at once, then every 30 seconds", async () => {
  await start();

  expect(sync).toHaveBeenCalledTimes(1);

  expect(useSyncStatus.getState().state).toBe("idle");

  await vi.advanceTimersByTimeAsync(29_999);

  expect(sync).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(1);

  expect(sync).toHaveBeenCalledTimes(2);
});

test("starts at the same time make one loop", async () => {
  const db = await testDb();

  // StrictMode runs the starting effect twice.
  await Promise.all([startSync(db, onApplied), startSync(db, onApplied)]);

  await vi.advanceTimersByTimeAsync(0);

  expect(createEngine).toHaveBeenCalledTimes(1);

  expect(sync).toHaveBeenCalledTimes(1);
});

test("pulled changes reload the screens", async () => {
  sync.mockResolvedValueOnce({ pulled: 2 });

  await start();

  expect(onApplied).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(30_000);

  expect(onApplied).toHaveBeenCalledTimes(1);
});

test("syncSoon waits for the burst of edits, syncNow does not", async () => {
  await start();

  syncSoon();

  await vi.advanceTimersByTimeAsync(1_499);

  expect(sync).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(1);

  expect(sync).toHaveBeenCalledTimes(2);

  syncNow();

  await vi.advanceTimersByTimeAsync(0);

  expect(sync).toHaveBeenCalledTimes(3);
});

test("runs never overlap: a request during a run goes right after it", async () => {
  let finish = () => {};

  sync.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve({ pulled: 0 }))));

  await start();

  syncNow();

  syncNow();

  await vi.advanceTimersByTimeAsync(0);

  expect(sync).toHaveBeenCalledTimes(1);

  finish();

  await vi.advanceTimersByTimeAsync(0);

  expect(sync).toHaveBeenCalledTimes(2);
});

test("failures back off, doubling up to 5 minutes", async () => {
  sync.mockRejectedValue(new Error("offline"));

  await start();

  expect(useSyncStatus.getState()).toMatchObject({ state: "error", error: "offline" });

  // 1st failure: 60 s, then 120 s, 240 s, then capped at 300 s.
  for (const wait of [60_000, 120_000, 240_000, 300_000, 300_000]) {
    const before = sync.mock.calls.length;

    await vi.advanceTimersByTimeAsync(wait - 1);

    expect(sync.mock.calls.length).toBe(before);

    await vi.advanceTimersByTimeAsync(1);

    expect(sync.mock.calls.length).toBe(before + 1);
  }

  sync.mockResolvedValue({ pulled: 0 });

  await vi.advanceTimersByTimeAsync(300_000);

  expect(useSyncStatus.getState()).toMatchObject({ state: "idle", error: null });

  // Success resets the back-off to the normal poll.
  await vi.advanceTimersByTimeAsync(30_000);

  expect(sync.mock.calls.length).toBe(8);
});

test("Drive's Retry-After wins over the back-off", async () => {
  sync.mockRejectedValueOnce(new RetryLater(7));

  await start();

  await vi.advanceTimersByTimeAsync(6_999);

  expect(sync).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(1);

  expect(sync).toHaveBeenCalledTimes(2);
});

test("a round that raced a local edit runs again at once, without showing an error", async () => {
  const states: string[] = [];

  const unsubscribe = useSyncStatus.subscribe((s) => states.push(s.state));

  sync.mockRejectedValueOnce(new Error("local_edit_raced"));

  await start();

  // Well under the 30 s poll and the 60 s back-off.
  await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(2), { timeout: 100, interval: 1 });

  unsubscribe();

  expect(states).not.toContain("error");

  expect(useSyncStatus.getState()).toMatchObject({ state: "idle", error: null });
});

test("being signed out stops the loop and says so", async () => {
  // Rust commands reject with a plain string.
  sync.mockRejectedValueOnce("signed_out");

  await start();

  expect(useSyncStatus.getState()).toMatchObject({ state: "off", error: "signed_out" });

  await vi.advanceTimersByTimeAsync(600_000);

  expect(sync).toHaveBeenCalledTimes(1);
});

test("the engine encrypts through Rust", async () => {
  await start();

  expect(createEngine).toHaveBeenCalledWith(
    expect.objectContaining({ cipher: expect.objectContaining({ status: expect.any(Function) }) }),
  );
});

test("after turning encryption on or unlocking, a locked loop restarts and uploads everything again", async () => {
  const encryptAll = vi.fn(async () => {});

  vi.mocked(createEngine).mockReturnValue({ sync, encryptAll } as unknown as ReturnType<typeof createEngine>);

  sync.mockRejectedValueOnce(new Error("locked"));

  const db = await testDb();

  await startSync(db, onApplied);

  await vi.advanceTimersByTimeAsync(0);

  expect(useSyncStatus.getState()).toMatchObject({ state: "off", error: "locked" });

  await encryptionChanged(db);

  await vi.advanceTimersByTimeAsync(0);

  expect(encryptAll).toHaveBeenCalledTimes(1);

  expect(sync).toHaveBeenCalledTimes(2);

  expect(useSyncStatus.getState()).toMatchObject({ state: "idle", error: null });
});

test("re-queueing for encryption waits for a running round, then goes before the next upload", async () => {
  const calls: string[] = [];

  let finish = () => {};

  sync.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve({ pulled: 0 }))));

  sync.mockImplementation(async () => (calls.push("sync"), { pulled: 0 }));

  const encryptAll = vi.fn(async () => void calls.push("encryptAll"));

  vi.mocked(createEngine).mockReturnValue({ sync, encryptAll } as unknown as ReturnType<typeof createEngine>);

  const db = await testDb();

  await startSync(db, onApplied);

  await vi.advanceTimersByTimeAsync(0);

  // A round is uploading: its `sent` must not drop the encrypted copies queued now.
  await encryptionChanged(db);

  await vi.advanceTimersByTimeAsync(0);

  expect(encryptAll).not.toHaveBeenCalled();

  finish();

  await vi.advanceTimersByTimeAsync(0);

  expect(calls).toEqual(["encryptAll", "sync"]);
});
