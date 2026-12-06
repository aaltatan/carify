# 0002. One serialized database connection; transactions pass a `tx`

- Status: accepted
- Date: 2026-12-04

## Context

The app and the sync engine touch the database at the same time (the user saves while a pull
applies). SQLite allows one writer, and a `BEGIN ... COMMIT` only works if all its statements run
on the same connection. If statements from two callers interleave on one connection, one caller's
`COMMIT` ends the other's transaction.

## Decision

- Rust (`db.rs`) holds **one connection behind a Mutex**.
- In TypeScript, every database call goes through **one `serial()` queue** (`data/serial.ts`):
  each call starts only after the previous one settles.
- A transaction (`withTransactionAsync`) runs its whole body as one queued job and hands the body a
  `tx` handle. Statements inside the body must use `tx`, never the outer `db`, otherwise they
  would wait behind the transaction they belong to.
- Tests use the same interface over Node's `node:sqlite`, in memory.

## Consequences

- Transactions can't be split or interleaved; sync and the UI can't corrupt each other.
- Everything is sequential, which is fine for a personal app's data size.
- Forgetting `tx` inside a transaction deadlocks. Tests catch it, and the type of `tx` is the only
  thing the body should call.
