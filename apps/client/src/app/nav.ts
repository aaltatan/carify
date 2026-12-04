import { create } from "zustand";
import type { RecordKind } from "../data/repositories/records";

export type Screen =
  | { name: "garage" }
  | { name: "newCar" }
  | { name: "settings" }
  | { name: "car" | "profile" | "history" | "maintenance" | "reports"; carId: string }
  | { name: "log"; carId: string; kind: RecordKind; recordId?: string };

type Nav = {
  stack: Screen[];
  push(screen: Screen): void;
  /** Pops the top screen; false (and no change) when only the root is left. */
  back(): boolean;
  reset(screen: Screen): void;
};

export const useNav = create<Nav>((set, get) => ({
  stack: [{ name: "garage" }],
  push: (screen) => set((s) => ({ stack: [...s.stack, screen] })),
  back: () => {
    if (get().stack.length < 2) {
      return false;
    }

    set((s) => ({ stack: s.stack.slice(0, -1) }));

    return true;
  },
  reset: (screen) => set({ stack: [screen] }),
}));
