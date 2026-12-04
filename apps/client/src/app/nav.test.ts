import { beforeEach, expect, test } from "vitest";
import { useNav } from "./nav";

beforeEach(() => useNav.getState().reset({ name: "garage" }));

test("back on the root returns false and keeps the stack", () => {
  expect(useNav.getState().back()).toBe(false);

  expect(useNav.getState().stack).toEqual([{ name: "garage" }]);
});

test("push then back returns true and restores the previous screen", () => {
  useNav.getState().push({ name: "settings" });

  expect(useNav.getState().back()).toBe(true);

  expect(useNav.getState().stack).toEqual([{ name: "garage" }]);
});

test("reset replaces the stack", () => {
  useNav.getState().push({ name: "settings" });

  useNav.getState().reset({ name: "newCar" });

  expect(useNav.getState().stack).toEqual([{ name: "newCar" }]);
});
