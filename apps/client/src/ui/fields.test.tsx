// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import "../i18n";
import { QuantityField } from "./fields";

afterEach(cleanup);

test("the length quantity field offers length units only", () => {
  const onChange = vi.fn();

  render(
    <QuantityField
      label="Odometer"
      family="length"
      value={{ text: "", unit: "km" }}
      onChange={onChange}
      unitsShown={["km", "mi", "kg"]}
    />,
  );

  expect(screen.getByRole("option", { name: "mi" })).toBeTruthy();

  expect(screen.queryByRole("option", { name: "kg" })).toBeNull();

  fireEvent.change(screen.getByLabelText("Odometer: Units"), { target: { value: "mi" } });

  expect(onChange).toHaveBeenCalledWith({ text: "", unit: "mi" });
});
