# 0003. The currency can't change while signed in to sync

- Status: accepted
- Date: 2026-12-04

## Context

Money is stored as integer minor units (cents) **without a currency**; the currency is one global
setting that is shown next to every amount. Changing it doesn't convert anything. If two synced
devices had different currencies, or the currency changed after devices had already merged, the
same number would mean different amounts on different screens, and reports would silently mix them.

## Decision

- The currency setting is synced (it is in `SYNCED_SETTINGS`), so all devices share one.
- **Changing the currency is blocked while signed in to sync** (Settings says "Sign out of sync to
  change the currency"). To change it: sign out, change, sign in again.
- The user guide tells the owner to **set the currency before adding a second device**.
- Backup import is likewise only allowed while signed out.

## Consequences

- No silent mixing of currencies; no currency conversion code.
- A deliberate change takes a few extra steps. Signing out keeps all local data.
- Nothing stops two *signed-out* devices from choosing different currencies; the first sign-in
  merges them by last writer, so the guide says to align them first.
