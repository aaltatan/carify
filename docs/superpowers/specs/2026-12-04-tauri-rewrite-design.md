# Carify v2: rewrite on the Waraqa stack, with Google Drive sync

Date: 2026-12-04

## Intent

Carify v1 is an Expo / React Native Android app (spec: `2026-12-03-carify-design.md`, code: the
last Expo commit on `master`). The owner wants Carify rebuilt on the stack of their other app,
**Waraqa** (`C:\Users\aaltt\dev\private\simple-sticky-notes`, read its `CLAUDE.md` and
`docs/sync-protocol.md` first), so both apps share one way of working: Tauri 2 + React, for
**Android and Windows desktop**, with Waraqa's **Google Drive backup and multi-device sync** and
its **end-to-end encryption**.

The owner is the only user today. The app must be ready to publish (Play Store, public repo) later.

## Goals

1. **Feature parity with v1** on both platforms: garage (several cars, add/edit/archive), car
   profile, maintenance schedule with presets and due status (km or date, whichever first),
   logging (service, fuel, charging, expense, reading), history, reports, settings (language,
   currency, units), due-soon/overdue notifications, Arabic + English with full RTL.
2. **JSON backup export and import**, and the importer reads **carify v1 backups**
   (`BACKUP_VERSION = 1`, validated as `src/data/backup.ts` does today). This is the only way the
   owner's v1 data moves over.
3. **Google Drive sync** exactly as Waraqa's protocol: sign in with Google, hidden
   `appDataFolder`, one writer per file, numbered log batches, snapshots, HLC field-level merge,
   offline first, background push/pull, clean-up by each device.
4. **End-to-end encryption**, opt-in, as Waraqa: passphrase → Argon2id-wrapped master key stored as
   a `keyring` entity, payloads sealed with XChaCha20-Poly1305 in Rust, master key in OS secure
   storage.
5. **Publish-ready**: Android APK (sideload) and AAB (Play Store), Windows installer, MIT license,
   no personal values in the repo, docs a stranger could follow to set up their own Google Cloud
   project.

## Non-goals

- Waraqa's desktop-only sticky-note features: floating note windows, tray icon, global hotkeys,
  autostart. Desktop Carify is one ordinary resizable window.
- iOS, web build, other cloud providers.
- A shared sync package between Waraqa and Carify (approach 2, rejected below).
- Reading the v1 Expo SQLite database. Data moves only through a v1 JSON backup.
- New features beyond v1 parity.

## Anti-goals (failure even if it works)

- OAuth client IDs, tokens, the master key or the signing key in Git, SQLite, logs or the UI.
- Anything outside the client's merge code reading envelope payloads (would break under E2EE).
- A device writing or deleting another device's Drive files.
- Losing a v1 record on import, or a synced edit on merge.

## Approaches

1. **Rewrite in this repo, copy Waraqa's sync code in. (Chosen.)** Remove Expo, scaffold Tauri in
   Waraqa's layout, move `src/domain/` over unchanged, copy and adapt Waraqa's `sync/`, `lib/hlc.ts`,
   Drive transport, `auth.rs`, `crypto.rs` and their tests to Carify's entities, rebuild every
   screen in React + Tailwind. Trade-off: sync code lives twice; a sync fix in one app is ported by
   hand. Chosen because Waraqa's `sync/` is pure TS with injected adapters, so it copies cleanly, and
   it gets Carify working without first building shared infrastructure.
2. **Extract sync/auth/crypto into a shared package.** No duplication, but Waraqa is private and
   Carify public, so the package must be published openly, and three repos have to move together
   before Carify gets one screen. Rejected for now; can be extracted later.
3. **Keep Expo, add Drive sync to it.** Rejected: the owner asked for Waraqa's stack.

## Decided

### Stack (same as Waraqa `CLAUDE.md` §2, minus desktop-only plugins)

Tauri 2 (Rust) · React + TypeScript strict + Vite + Tailwind CSS (logical utilities only) · SQLite
via a small own Rust module (`db.rs`, rusqlite, one connection; see Task 2 ruling), migrations in Rust · Zustand for UI state, repositories over SQLite as source
of truth (`tauri-plugin-sql` pools connections with no options, so BEGIN and COMMIT can land on different connections and new ones reset `foreign_keys` to ON) · Zod at every boundary · `tauri-plugin-http`, `-notification`, `-dialog`, `-fs`, `-opener`,
`-log`, `-deep-link` (Android), `-single-instance` (desktop) · `keyring-core` with the Windows and
Android native stores · `chacha20poly1305`, `argon2` · pnpm, ESLint, Prettier, Vitest. No editor
(TipTap) and no FTS: Carify has no rich text or full-text search.

### Repo

- Work on a new branch. Tag the last Expo commit `v1-expo` before deleting anything (owner's v1
  stays recoverable).
- Layout as Waraqa: `apps/client/{src,src-tauri}`, `docs/` with `decisions/` ADRs.
- Expo, React Native, Jest, `android/`, `eas.json`, `app.json`, `metro.config.js` are removed.
  `AGENTS.md` (Expo-specific) is replaced by a `CLAUDE.md` in Waraqa's style for the new stack.
- `src/domain/**` (schemas, units, maintenance, tires, dates, numbers, reports, records) moves to
  `apps/client/src/domain/` unchanged; its tests move from Jest to Vitest.
- Identifier `com.carify.app`, product name `Carify`, deep link `com.carify.app:/oauth2redirect`.

### Data and sync

- Migrations stay in TypeScript (`src/data/migrations.ts`, `PRAGMA user_version`) instead of moving to Rust. They run through the `Db` interface, so Vitest runs the exact same SQL against `node:sqlite`. Rust migrations would need a second copy for tests.
- Local tables keep v1's shape: `cars`, `maintenance_items`, `records`, `service_items`,
  `settings`. Device-local only: `notification_log` plus Waraqa's `outbox`, `sync_entities`,
  `sync_state`.
- Synced entity types: `car`, `maintenance_item`, `record`, `service_item`, `settings`, `keyring`.
  One entity per row; `settings` is one entity holding all synced preferences.
- Merge: field-level last-writer-wins per column, Waraqa's `merge()` without the note-body
  conflict path (Carify has no body). `profile_json` and `data_json` are **one field each** (owner
  is the only user; concurrent edits to two different profile fields on two devices keep one).
  `deleted_at` maps to the `deleted` tombstone.
- Protocol, file layout, push/pull timing, back-off, clean-up and clock-skew warning: unchanged from
  Waraqa's `docs/sync-protocol.md`, copied into Carify's docs with names changed.
- Encryption: unchanged from Waraqa ADR 0012.
- *(Builder's call, by the design author)* Synced settings: currency, the four units, `soon_km`,
  `soon_days`. **Device-local:** language (phone in Arabic, PC in English is a real case).
- *(Builder's call)* Backup import (v1 or v2) is allowed only while the device is **not signed in
  to sync**. Imported rows are then ordinary local data that uploads on the next sign-in. This avoids
  inventing clocks for imported rows.
- **Currency change under sync (owner decided):** blocked while signed in to sync. Settings
  explains why and says to sign out first. Off sync it works as v1's `changeCurrency`: it rescales
  every amount, and on the next sign-in the rescaled records upload as newer edits. Known limit:
  a record another device adds before it receives the new currency keeps the old scale. The user
  guide says to change currency before adding other devices.

### Google sign-in

- A **new Google Cloud project "Carify"** with a Desktop-app client and an Android client
  (package `com.carify.app` + signing key SHA-1), published *In production*. IDs read at build time
  from git-ignored `src-tauri/.env`, with a committed `.env.example`. Setup steps in
  `docs/google-drive-setup.md`, adapted from Waraqa's.
- *(Builder's call)* The owner creates the project before phase 4. Until then, sync is built and
  tested against the in-memory transport. Phase 4 is done only after a real sign-in on both
  platforms.
- *(Builder's call)* A **new Android signing key** made the Waraqa way (`docs/install-android.md`),
  not v1's EAS key. v1 has one user, so the switch is: export a v1 backup, uninstall v1, install v2,
  import. The user guide states that order.

### Platforms

- **Desktop:** one window, cars in a start-side sidebar, screens in the main area.
- **Android:** single-column screens as in v1; hardware back closes the current screen/dialog
  before leaving the app.
- **Notifications:** Android schedules with `tauri-plugin-notification` (rescheduled on start and
  after each sync). Desktop checks due items on start and hourly while the app runs, and notifies.
  `notification_log` stays device-local, so each device notifies once.
- Arabic-capable font bundled (Android WebView fonts vary).

### Docs (part of done, written for a non-expert owner)

`README.md`, `CLAUDE.md`, `docs/`: user guide, stack primer, developer setup, install-desktop,
install-android (signing key, APK + AAB), google-drive-setup, sync-protocol, development workflow,
ADRs for each phase.

### Build order (finish, test, then move on)

0. Branch, tag, scaffold Tauri; domain moved with passing Vitest; Android and Windows dev builds run.
1. Local app, desktop first: database + repositories, all v1 screens, i18n/RTL, notifications.
2. Android build of the same app, back button, notifications.
3. Backup export/import, including a v1 backup fixture test.
4. Google sign-in + Drive sync (engine, merge, transport, status in Settings, Sync now).
5. Encryption.
6. Release builds (APK, AAB, Windows installer) and docs pass.

## Left to the builder

Component structure, navigation mechanism (no router dependency unless one is clearly needed;
ask before adding any dependency not listed above), visual design within Waraqa's conventions,
exact Rust migration text, and how v1's i18n JSON strings are carried into Waraqa's i18n style.
