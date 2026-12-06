# 0004. Migrations stay in TypeScript

- Status: accepted
- Date: 2026-12-04

## Context

Waraqa defines SQL migrations in Rust. In Carify the schema is small and the tests matter: Vitest
should run the **exact same SQL** the app runs, against a real SQLite, with no Tauri around it.

## Decision

Migrations are a list of SQL strings in `src/data/migrations.ts`. `PRAGMA user_version` records how
many have run; on start each newer one is applied in its own transaction and bumps
`user_version` in that same transaction. Rust's `db.rs` only runs SQL it is given. Tests open an
in-memory `node:sqlite` database and run the same function.

## Consequences

- Tests exercise the real schema and the real upgrade path.
- Never edit a migration that has shipped: add a new entry at the end of the list.
- A crash mid-migration leaves the previous version intact (transaction).
- An older app opening a database from a newer one is not supported; installs only move forward.
