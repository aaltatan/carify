// @vitest-environment jsdom
import { invoke } from "@tauri-apps/api/core";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useAccount } from "../sync/account";
import { renderWithApp, testDb } from "../test/render";
import { Settings } from "./Settings";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

beforeEach(() => useAccount.setState({ configured: true, account: null }));

afterEach(cleanup);

test("without a Google client, sign-in is shown as unavailable", async () => {
  useAccount.setState({ configured: false });

  await renderWithApp(<Settings />, await testDb());

  const button = (await screen.findByRole("button", { name: "Sign in with Google" })) as HTMLButtonElement;

  expect(button.disabled).toBe(true);

  expect(screen.getByText(/Sign-in is not available/)).toBeTruthy();
});

test("signed in shows the account; signing out unlocks the settings sync guards", async () => {
  useAccount.setState({ account: { id: "a1", name: "me@example.com" } });

  await renderWithApp(<Settings />, await testDb());

  expect(await screen.findByText("Signed in as me@example.com")).toBeTruthy();

  expect(((await screen.findByLabelText("Currency")) as HTMLInputElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

  await waitFor(() => expect(((screen.getByLabelText("Currency")) as HTMLInputElement).disabled).toBe(false));

  expect(invoke).toHaveBeenCalledWith("auth_sign_out");

  expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeTruthy();
});
