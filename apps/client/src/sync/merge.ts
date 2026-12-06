import type { Hlc } from "../lib/hlc";

export type EntityType = "car" | "maintenanceItem" | "record" | "serviceItem" | "settings" | "keyring";

/** An entity's synced fields (plus `deleted`) and the clock of the last write to each field. */
export type Doc = {
  fields: Record<string, unknown>;
  clocks: Record<string, Hlc>;
};

/**
 * Field-level last-writer-wins: for every field, the side with the higher clock wins. The result
 * doesn't depend on the order changes arrive in, and merging the same change twice changes nothing.
 * No Carify field needs a conflict copy, so `conflict` is always null; `type` is kept for the engine.
 */
export function merge(_type: EntityType, local: Doc | null, remote: Doc): { doc: Doc; conflict: null } {
  if (!local) {
    return { doc: remote, conflict: null };
  }

  const fields = { ...local.fields };

  const clocks = { ...local.clocks };

  for (const [key, remoteClock] of Object.entries(remote.clocks)) {
    if (remoteClock > (local.clocks[key] ?? "")) {
      // A clock without a field on the remote side means the field was removed there.
      if (key in remote.fields) {
        fields[key] = remote.fields[key];
      } else {
        delete fields[key];
      }

      clocks[key] = remoteClock;
    }
  }

  return { doc: { fields, clocks }, conflict: null };
}

// A missing field equals null: a column added by a migration is null in every row, and stamping it
// on upgrade would beat a value another device set earlier.
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Turns the current local values into a new version of `prev`: every field whose value changed gets a
 * fresh clock. Returns null when nothing changed.
 */
export function recordLocal(prev: Doc | null, current: Record<string, unknown>, now: () => Hlc): Doc | null {
  const changed = new Set<string>();

  for (const f of new Set([...Object.keys(current), ...Object.keys(prev?.fields ?? {})])) {
    if (!same(current[f], prev?.fields[f])) {
      changed.add(f);
    }
  }

  if (changed.size === 0) {
    return null;
  }

  const clocks = { ...prev?.clocks };

  const stamp = now();

  for (const key of changed) {
    clocks[key] = stamp;
  }

  return { fields: { ...current }, clocks };
}
