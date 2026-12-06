# Architecture Decision Records

One short file per significant decision, so later readers (you, or Claude in a new session) know
**why** something is the way it is, not just what it is.

- Name: `NNNN-short-title.md`, numbered in order.
- Never rewrite an accepted ADR. If a decision changes, write a new one and mark the old one
  "Superseded by NNNN".
- Keep it under a page.

| ADR | Decision |
|---|---|
| [0001](0001-tauri-rewrite.md) | Rewrite Carify with Tauri 2 instead of Expo |
| [0002](0002-db-adapter-transactions.md) | One serialized database connection, transactions pass a `tx` |
| [0003](0003-currency-lock.md) | The currency can't change while signed in to sync |
| [0004](0004-ts-migrations.md) | Migrations stay in TypeScript |
| [0005](0005-own-sqlite-module.md) | Our own rusqlite module instead of `tauri-plugin-sql` |
| [0006](0006-forward-compatibility.md) | How an older app treats data from a newer one |
| [0007](0007-timed-reminders.md) | Timed reminders are a schedule on the maintenance item |
| [0008](0008-estimated-due-dates.md) | Estimated dates for km due points |

## Template

```markdown
# NNNN. Title

- Status: proposed | accepted | superseded by NNNN
- Date: YYYY-MM-DD

## Context
## Decision
## Consequences
```
