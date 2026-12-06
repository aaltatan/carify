# 0001. Rewrite Carify with Tauri 2

- Status: accepted
- Date: 2026-12-04

## Context

Carify v1 was a React Native + Expo Android app with all data on the phone. Two things were
wanted that v1 couldn't do well: a **Windows** version, and **sync** between devices without
running a server. The owner had already built the same combination in
[Waraqa](https://github.com/aaltatan/waraqa) (Tauri 2 + React + SQLite, sync through the user's
own Google Drive, optional end-to-end encryption), so its design is proven and understood.

## Decision

Rebuild Carify as a Tauri 2 app (Rust shell, React + TypeScript + Tailwind UI) for Windows and
Android, in `apps/client`, following Waraqa's structure: a pure-TypeScript sync engine, Google
Drive `appDataFolder` as storage, Rust-owned sign-in and encryption, and the same documentation
set. The domain code (units, money, maintenance due logic, schemas) was ported as it was. v1
stays at the Git tag `v1-expo`, and its backup files import into v2.

## Consequences

- One codebase for both platforms; no cloud build service, no server to run or pay for.
- The owner needs the Rust, Android SDK and Google Cloud setup described in the docs.
- Releases are built locally; Android needs the owner's own upload key.
- v1 installs can't be updated in place (different signing key): users export a backup, uninstall
  and import ([user guide](../user-guide.md)).
