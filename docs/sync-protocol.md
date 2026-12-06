# Sync protocol (Google Drive)

How devices exchange cars and records through the user's Google Drive. Keep this file and
[CLAUDE.md §5](https://github.com/aaltatan/carify/blob/main/CLAUDE.md) in step; this file has the details.

## 1. The one rule: every file has exactly one writer

Each device only ever creates, changes or deletes **its own** files. Other devices just read them.
So two devices can never overwrite each other, and no locking or server is needed.

## 2. Sign-in

- Google OAuth, **authorization code flow with PKCE**. Windows uses a *Desktop app* client
  (Google requires its "client secret", which can't be secret in an installed app); Android an
  *Android* client. The IDs are read at build time from the git-ignored `src-tauri/.env`
  ([google-drive-setup.md](google-drive-setup.md)).
- Permissions: `drive.appdata` (plus `openid email` to show who is signed in), with
  `access_type=offline` so Google returns a refresh token. The app sees only its own hidden
  folder, never the user's other files.
- Windows: the system browser, and the reply is caught on a `http://127.0.0.1:<port>` loopback.
  Android: a custom-scheme redirect, `com.carify.app:/oauth2redirect`, caught by a deep link.
- The **Rust side owns sign-in** (`auth.rs`): it keeps the refresh token in OS secure storage
  (Windows Credential Manager, Android Keystore), refreshes access tokens and gives a short-lived
  access token to the TypeScript transport. Tokens never go into SQLite, logs or Git.
- Signing out deletes the stored tokens; data stays on the device.
- **Currency lock:** while signed in, the currency can't be changed, and a **backup import** is
  refused. See [ADR 0003](decisions/0003-currency-lock.md).

## 3. Files in the app folder

The app folder is Drive's hidden `appDataFolder`. Drive addresses files by id, so every file sits
directly in it and its **name is the whole path** ("folders" are name prefixes).

```
devices/<device_id>.json          status: name, platform, last_seen_at, read vector
log/<device_id>/<seq>.json        one batch of changes this device made; seq is 10 digits
snapshots/<device_id>.json        everything this device knows, for new devices and clean-up
```

- `device_id` is a UUID made when the app is first run (reinstall = new device).
- `seq` counts up from `0000000001` per device and is never reused, so names sort in order.
- **Log batch**: `{ device_id, seq, created_at, changes: Envelope[] }`, kept under 3 MB (Drive's
  multipart upload limit is 5 MB).
- **Device status**: `{ device_id, name, platform, last_seen_at, read: { <other id>: <last seq applied> } }`.
- **Snapshot**: `{ device_id, created_at, seq, read, entities: Envelope[] }`: the latest envelope
  of every entity (tombstones included), the last own `seq` it covers, and the read vector it reflects.

### Envelope and entity types

```
{ id, type, hlc, deleted, encrypted, payload }     payload = JSON string (or hex ciphertext)
```

Entity types: `car`, `maintenanceItem`, `record`, `serviceItem`, `settings`, `keyring`. A payload
holds the camelCase fields of that row (`createdAt`, `updatedAt`, `deletedAt`...) plus `clocks`
(field → HLC). `settings` and `keyring` each have one fixed id, so every device merges into the
same entity.

A `maintenanceItem` may carry `scheduleJson` (a timed reminder: unit, every, from, time, weekdays,
kept as one field so a schedule merges whole) and `doneAt` (the last "Done", local time). Both
are optional in the payload: a version from before timed reminders doesn't send them. In the local
scan a missing field equals `null`, so a column added by a migration is not stamped as an edit
when a device updates (the stamp would beat a value another device set earlier).

**Synced settings** are exactly `SYNCED_SETTINGS` in `src/sync/store.ts`: `currency`, the
`unit.*` keys, `soon_km`, `soon_days`. **Never in a payload:** `language`, `notification_log`,
`outbox`, `sync_entities`, `sync_state`.

Storage never reads payloads, and nothing outside the merge code does either, so everything keeps
working once payloads are encrypted.

## 4. Forward compatibility

A newer app version may add entity types, record kinds or fields. An older version must neither
crash nor lose them. The rules ([ADR 0006](decisions/0006-forward-compatibility.md)):

1. **Unknown entity types are skipped.** Their envelopes are ignored, not an error.
2. **Records with an unknown `kind` are skipped entirely** (the row is not stored), because a
   record's `kind` decides how its data is read.
3. **Unknown fields are dropped together with their clocks.** For `settings`, keys outside
   `SYNCED_SETTINGS` are dropped the same way. (Keeping a clock without its field would read as a
   removal on the next merge.)
4. **Tombstones leave the row in place.** Carify never hard-deletes: a delete is the row's
   `deletedAt` being set, and it travels as the `deleted` flag plus the `deletedAt` field. The
   `deleted` flag has its own clock, so a later restore beats an earlier delete and vice versa.

Skipped or dropped data is simply not applied; it stays in the other devices' files, so an
updated app reads it later from the log or a snapshot.

## 5. Encryption (opt-in)

Once on, every payload except the `keyring` entity's is hex `nonce || XChaCha20-Poly1305
ciphertext` with `encrypted: true`, bound to `id|type|deleted`. The `keyring` entity carries the
master key wrapped with the passphrase (Argon2id). A pull applies keyring envelopes first, then
decrypts the rest.

A device that has no key while encryption is on is **locked**. **A locked device never uploads,
snapshots included:** `seal` throws `Locked`, and the sync round stops with "locked". Turning
encryption on or unlocking re-queues every entity and writes a new snapshot, so the cloud copy
becomes encrypted. The master key is kept only in OS secure storage and in Rust memory.

## 6. Push (send my changes)

1. Debounced 1.5 s after the last local change, and on "Sync now".
2. Each round first compares the tables with `sync_entities` and queues what changed in `outbox`.
3. Take the outbox entries (one per entity, the newest) as batches under 3 MB, each with the
   next `seq`.
4. Upload `log/<device_id>/<seq>.json`, never overwriting. Drive allows duplicate names, so the
   transport looks for the name first (safe, since only this device writes it).
5. On success advance `next_seq` and clear those outbox entries. On failure keep them and retry
   with backoff.
6. Then pull immediately.

A push is never rejected; conflicts are merged when pulling.

## 7. Pull (get other devices' changes)

1. Every 30 s while the app is open, on focus/resume, on "Sync now", and after each push. Back
   off exponentially to 5 min while offline or on HTTP 429 (honor `Retry-After`).
2. List `log/` to find the other devices.
3. For each, download `log/<other>/<read[other] + 1>.json`, then the next, until a file isn't
   there. Apply per device in `seq` order.
4. Apply the changes, then save the `read` vector. Applying is idempotent.
5. Rewrite own `devices/<device_id>.json` if `read` changed or `last_seen_at` is over an hour old.

**First sync of a new device:** read the newest snapshot, merge it, set `read` from it, then pull
logs as usual. With no snapshot, read every log from `seq` 1.

## 8. Merging (no server to decide)

A pure function in `sync/merge.ts`. It gives **the same result on every device, in any order
changes arrive, applied once or many times** (tests shuffle and repeat inputs).

- **Field-level last-writer-wins:** every field has a clock in `payload.clocks[field]`; the higher
  HLC wins. A clock without a field on the remote side means that field was removed.
- No Carify field needs a conflict copy, so there is no conflict UI.
- Hybrid logical clock: `<wall ms>-<counter>-<device short id>`, sorts as a plain string
  (`lib/hlc.ts`). A warning appears if the device clock is more than 2 minutes off Drive's `Date` header.

## 9. Clean-up (done by the devices, no scheduled job)

- A device is **active** if its `last_seen_at` is under 90 days old.
- About once a day, with an empty outbox, each device writes its own snapshot.
- A device deletes **its own** log batches only once every active device has read past them and
  its snapshot covers them.
- A device back after more than 90 days restarts from a snapshot and then pushes whatever its
  outbox holds, so offline edits are not lost.

## 10. Other storage providers

The engine talks to a `Transport` interface (`sync/transport/transport.ts`: list, read, create,
overwrite own file, delete own file); `gdrive.ts` implements it. One device syncs with one
provider at a time.
