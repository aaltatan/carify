# 0006. Forward compatibility: how an older app treats newer data

- Status: accepted
- Date: 2026-12-06

## Context

Devices update at different times. A newer Carify may add an entity type, a record kind, a field
or a synced setting, and write it to Drive where an older Carify on another device reads it. The
old app must neither crash nor corrupt its data, and the newer data must not be lost for the day
the old app is updated.

## Decision

An older app applies only what it understands, and skips the rest:

1. **Unknown entity types are skipped.** The envelope's `type` is any string on the wire; types
   not in the known list are ignored.
2. **Records with an unknown `kind` are skipped entirely.** The `kind` decides how a record's data
   is read, so half-applying it would be wrong.
3. **Unknown fields are dropped together with their clocks.** A clock without its field would be
   read as "this field was removed" by the next merge. For `settings`, keys outside
   `SYNCED_SETTINGS` are dropped the same way.
4. **Tombstones leave rows in place.** Carify never hard-deletes. A delete is `deletedAt` being
   set, and travels as the envelope's `deleted` flag plus that field, so the row, its relations
   and its history survive and a restore can win by clock.

Skipping applies to what this device *stores*. The other devices' log files and snapshots are not
touched, so the updated app reads the skipped data later.

## Consequences

- An old and a new device keep syncing the data they both understand.
- Data of a newer kind doesn't reach an old device until it is updated, and edits it makes
  meanwhile don't carry the newer fields (the newer device keeps its own copy of them).
- Every new field or type in a future version needs a regression test for these rules.
