import { describe, expect, it } from "vitest";
import { createClock, hlcTime } from "./hlc";

const A = "019a0000-0000-7000-8000-00000000000a";

describe("hlc", () => {
  it("is strictly increasing even when the wall clock stands still or goes back", () => {
    let t = 1_000;

    const clock = createClock(A, () => t);

    const stamps = [clock.now(), clock.now()];

    t = 500;

    stamps.push(clock.now());

    t = 2_000;

    stamps.push(clock.now());

    expect([...stamps].sort()).toEqual(stamps);

    expect(new Set(stamps).size).toBe(stamps.length);
  });

  it("stays ahead of stamps from a device whose clock is fast", () => {
    const clock = createClock(A, () => 1_000);

    const remote = "0000000009000-0003-ffffffff";

    clock.see(remote);

    const next = clock.now();

    expect(next > remote).toBe(true);

    expect(hlcTime(next)).toBe(9_000);
  });

  it("ignores stamps older than its own", () => {
    const clock = createClock(A, () => 5_000);

    const first = clock.now();

    clock.see("0000000001000-0000-ffffffff");

    expect(clock.now() > first).toBe(true);
  });

  it("rolls the counter over into the wall time", () => {
    const clock = createClock(A, () => 1_000);

    clock.see("0000000001000-9999-ffffffff");

    expect(clock.now()).toBe("0000000001001-0000-0000000a");
  });
});
