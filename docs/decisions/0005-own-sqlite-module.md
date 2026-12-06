# 0005. Our own SQLite module instead of `tauri-plugin-sql`

- Status: accepted
- Date: 2026-12-04

## Context

Waraqa uses `tauri-plugin-sql`. Its connection pool can hand different statements to different
connections, so a `BEGIN` and its `COMMIT` can land on different connections, and a connection
setting such as `PRAGMA foreign_keys = OFF` (which sync needs, because a child row can arrive
before its parent) is per connection and can be lost when the pool opens a new one.

## Decision

Write a small Rust module, `src-tauri/src/db.rs`: `rusqlite` with the `bundled` feature (SQLite is
compiled in, identical on Windows and Android), **one connection behind a Mutex**, and
`PRAGMA foreign_keys = OFF` set once when it opens. It exposes a few Tauri commands (execute,
select, batch). No SQL plugin is used. See [ADR 0002](0002-db-adapter-transactions.md) for how
the TypeScript side serializes calls.

## Consequences

- Transactions and pragmas are reliable by construction.
- We own a small Rust module (under 200 lines with tests), and a plugin update can't change behavior.
- A new dependency (`rusqlite`) that Waraqa doesn't have; it needs a C compiler for the bundled
  SQLite, which the Android NDK and Visual Studio already provide.
