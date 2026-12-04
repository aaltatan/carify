# Carify v2 (Tauri + Google Drive sync) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Carify v1 on Waraqa's stack (Tauri 2 + React) for Android and Windows, with v1 backup import, Waraqa's Google Drive sync and opt-in end-to-end encryption.

**Architecture:** One Tauri app in `apps/client`. Carify v1's framework-free code moves unchanged: `src/domain`, and `src/data` with repositories, backup, currency and migrations, all behind the `Db` interface. So does `src/notifications/planner.ts`. A new `Db` adapter over `tauri-plugin-sql` replaces expo-sqlite. Screens are rebuilt as web React + Tailwind. Waraqa's pure-TS sync engine, Drive transport, HLC, Rust sign-in and Rust crypto are copied in and adapted to Carify's tables.

**Tech Stack:** Tauri 2, React 19, TypeScript strict, Vite, Tailwind 4, `tauri-plugin-sql` (SQLite), Zustand, Zod 4, i18next + react-i18next (kept from v1), Vitest, pnpm, Rust (`keyring-core`, `chacha20poly1305`, `argon2`).

**Spec:** `docs/superpowers/specs/2026-12-04-tauri-rewrite-design.md`

**Waraqa source (read, copy from, never modify):** `C:\Users\aaltt\dev\private\simple-sticky-notes` (abbreviated `W/` below, with `W/c/` = `W/apps/client/`).

## Global Constraints

- Identifier `com.carify.app`, product name `Carify`, deep link `com.carify.app:/oauth2redirect`.
- Android `minSdkVersion` 24, the same as Waraqa.
- Tailwind **logical** utilities only (`ms-/me-/ps-/pe-/start-/end-/text-start`), never `ml-/mr-/left-/right-`.
- Every user-facing string goes through i18n (en + ar).
- Bundle an Arabic-capable font.
- Zod at every boundary: SQLite rows read by sync, network, Tauri events, backup files.
- OAuth tokens and the master key live only in OS secure storage, handled in Rust. Never in SQLite, logs, the UI or Git.
- Google client IDs come only from git-ignored `apps/client/src-tauri/.env`. Commit only `.env.example`.
- A device writes or deletes only its own Drive files. Nothing outside the merge code reads `payload`.
- Device-local, never in a payload: `language`, `notification_log`, and the `outbox` / `sync_entities` / `sync_state` sync tables.
- **Dependencies:** ask before adding any dependency not named in this plan.
- Every TS/TSX file follows the owner's style: a blank line after each statement or small group, before every `return`, and around every block.
- Conventional commits. Each commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Before each commit:** `pnpm lint && pnpm typecheck && pnpm test` in `apps/client`, plus `cargo clippy` / `cargo test` when Rust changed.

## Spec amendment (made by the plan author, recorded in the spec in Task 1)

Migrations stay in TypeScript (`src/data/migrations.ts`, `PRAGMA user_version`) instead of moving to Rust. They run through the `Db` interface, so Vitest runs the exact same SQL against `node:sqlite`. Rust migrations would need a second copy for tests.

## Review Focus

1. **A transaction on a pooled connection.** `tauri-plugin-sql` uses a connection pool, so `BEGIN` and `COMMIT` could land on different connections. Expected: a failing `withTransactionAsync` leaves no partial rows. This is pinned by the adapter test in Task 2 and a device check in Task 9.
2. **Backup import while signed in.** Expected: the import is refused with a clear message, and no rows change. Pinned by a test in Task 7.
3. **Currency change while signed in.** Expected: the control is disabled with an explanation, and `changeCurrency` is never called. Pinned by a test in Task 7.
4. **A remote record whose car hasn't arrived yet.** Batches from two devices can arrive out of order. Expected: the row is written anyway (no FK failure), and the car shows up once its batch arrives. Pinned by a test in Task 11.
5. **A soft-deleted row from v1 or a remote delete.** Expected: it stays hidden everywhere and still syncs as `deletedAt`. A later restore on another device wins by clock. Pinned by a test in Task 11.

---

### Task 1: Branch, scaffold Tauri, move the framework-free code

**Files:**
- Create: `apps/client/` (`package.json`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `.prettierrc` if Waraqa has one, `index.html`, `src/main.tsx`, `src/index.css`, `src-tauri/{Cargo.toml,build.rs,tauri.conf.json,src/main.rs,src/lib.rs,capabilities/default.json,icons/}`). Base each on its `W/c/` counterpart.
- Move (`git mv`): `src/domain/**`, `src/data/**` (except `backupFiles.ts`), `src/notifications/planner*.ts`, `src/i18n/{en,ar}.json`, `src/i18n/i18n.test.ts`, `src/ui/carForm.ts`, `src/ui/carForm.test.ts`, `src/ui/format.ts`, `src/providers/prefs.ts`. All go to the same relative paths under `apps/client/src/`.
- Delete: the rest of `src/`, `android/`, `app.json`, `eas.json`, `metro.config.js`, `expo-env.d.ts`, `jest.*.ts`, `package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.js`, `AGENTS.md`, `assets/` (keep the icon source images in `apps/client/src-tauri/icons/source/`).
- Modify: `docs/superpowers/specs/2026-12-04-tauri-rewrite-design.md`, adding the spec amendment above under "Data and sync".

**Interfaces:**
- Produces: `newId(): string`, which is `crypto.randomUUID()` in `src/data/db.ts` (replaces `expo-crypto`). Every moved module keeps its v1 exports.

- [ ] **Step 1: Branch and tag.** `git tag v1-expo master && git switch -c v2-tauri`.
- [ ] **Step 2: Scaffold.** Copy Waraqa's client configs, then strip them:
  - `package.json`: name `carify`. Keep Waraqa's scripts. Dependencies are `@tauri-apps/api`, `plugin-sql`, `plugin-http`, `plugin-notification`, `plugin-dialog`, `plugin-fs`, `plugin-log`, `react`, `react-dom`, `zod`, `zustand`, `i18next`, `react-i18next`. No TipTap, no autostart, no global-shortcut.
  - `Cargo.toml`: Waraqa's list minus `tauri-plugin-global-shortcut` and `tauri-plugin-autostart`, and without the `tray-icon` feature.
  - `tauri.conf.json`: identifier and name from the Global Constraints, one visible window labelled `main`, 1024×720, min 360×560.
- [ ] **Step 3: Move and delete** the files listed above. Replace `expo-crypto` in `db.ts`. Replace `jest` globals with Vitest imports, and `require('node:sqlite')` in `testDb.ts` with `import { DatabaseSync } from 'node:sqlite'`.
- [ ] **Step 4: Run** `pnpm install && pnpm test`. Expected: every moved test passes (domain, repositories, backup, currency, planner, carForm, i18n). The i18n test may need `I18nManager` removed (Task 3 rewrites `src/i18n/index.ts`). Until then, move only `i18n.test.ts` cases that don't touch it.
- [ ] **Step 5: Run** `pnpm tauri dev`. Expected: an empty Carify window opens on Windows.
- [ ] **Step 6: Commit** `build: replace Expo with a Tauri 2 + Vite app, keep the domain and data code`.

### Task 2: `Db` adapter over `tauri-plugin-sql` with real transactions

**Files:**
- Modify: `apps/client/src/data/db.ts` (interface), `src/data/testDb.ts`, and the transaction callers `backup.ts`, `currency.ts`, `migrations.ts`, `repositories/cars.ts`, `repositories/records.ts`
- Create: `apps/client/src/data/tauriDb.ts`, `src/data/serial.ts`, `src/data/serial.test.ts`

**Interfaces:**
- Produces: `withTransactionAsync(task: (tx: Db) => Promise<void>): Promise<void>`. **The signature changes:** callers use `tx` inside the task, never `this.db`. Also `openTauriDb(): Promise<Db>`, and `serial(): <T>(job: () => Promise<T>) => Promise<T>` (a FIFO queue).

- [ ] **Step 1: Write the failing test** `serial.test.ts`:
  - `runs jobs one at a time in call order`: three jobs with staggered timers record their start and end. Expect `[s1,e1,s2,e2,s3,e3]`.
  - `a rejected job does not block the next`.
- [ ] **Step 2: Run** `pnpm test serial`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `serial()`** as a promise chain.
- [ ] **Step 4: Change the interface.** Update `testDb.ts` to pass a `tx` that is the same db. Update the five callers to use `tx`. Add a test to `repositories.test.ts`: `a throwing transaction leaves no rows`. It inserts a car through `tx` inside `withTransactionAsync`, then throws. Expect `SELECT COUNT(*) FROM cars` to be 0.
- [ ] **Step 5: Implement `openTauriDb()`** in `tauriDb.ts`. Load `Database.load('sqlite:carify.db')`. Every public call goes through one `serial()` queue. `withTransactionAsync` holds the queue for the whole task and gives the task a `tx` whose calls bypass the queue. With every call serialized, the pool never opens a second connection, so `BEGIN`, the task's statements and `COMMIT` share one connection. Write this reason as a comment. Run `PRAGMA foreign_keys = OFF` once after load: merge can deliver children before their parents (Review Focus 4), and v1 never relied on cascades. `runAsync` returns `{ changes: rowsAffected }`. Copy the log-and-rethrow from `W/c/src/db/index.ts`.
- [ ] **Step 6: Run** `pnpm test`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(data): Db adapter over tauri-plugin-sql with serialized transactions`.

### Task 3: App shell: provider, i18n/RTL, navigation, layout

**Files:**
- Create: `apps/client/src/app/App.tsx`, `src/app/nav.ts`, `src/app/nav.test.ts`, `src/app/Shell.tsx`
- Rewrite: `src/i18n/index.ts` (drop `I18nManager`), `src/providers/AppProvider.tsx`, based on v1's at tag `v1-expo` (`git show v1-expo:src/providers/AppProvider.tsx`)
- Add font: IBM Plex Sans Arabic (woff2, Regular + Bold, OFL) in `src/assets/fonts/`, declared in `index.css`.

**Interfaces:**
- Consumes: `openTauriDb`, `migrate`, the v1 repositories and `Prefs`.
- Produces:
  - `useApp(): App` and `useLoad<T>(loader, deps)`, with the same `App` type as v1 minus nothing.
  - `notifications: Notifier`, where `type Notifier = { reschedule(): Promise<void> }` is a no-op until Task 8.
  - `useNav` (Zustand): `{ stack: Screen[]; push(s: Screen): void; back(): boolean; reset(s: Screen): void }`.
  - `type Screen = { name: 'garage' } | { name: 'newCar' } | { name: 'settings' } | { name: 'car' | 'profile' | 'history' | 'maintenance' | 'reports'; carId: string } | { name: 'log'; carId: string; kind: RecordKind; recordId?: string }`.
  - `applyLanguage(lang: Language): Promise<void>` sets i18next's language and `document.documentElement.{lang,dir}`.

- [ ] **Step 1: Write the failing test** `nav.test.ts`:
  - `back on the root returns false and keeps the stack`.
  - `push then back returns true and restores the previous screen`.
  - `reset replaces the stack`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `nav.ts`.** On Android, `App.tsx` pushes a `history` entry for every `push` and handles `popstate` by calling `back()`, as `W/c/src/app/mobile/MobileApp.tsx:95-126` does. So the hardware back button closes screens first and leaves the app only from the root.
- [ ] **Step 4: Implement `Shell.tsx`.**
  - At width ≥ 768 px: a start-side sidebar of cars (active ones first) plus Settings, with the top screen in the main area.
  - Below 768 px: the top screen only, with a top bar holding a back button.
  - Layout uses CSS breakpoints, not a platform check.
- [ ] **Step 5: Language.** Language stays a row in `settings` (local only, per Task 10's mapping). Its first-run default comes from `navigator.language` through `pickLanguage`.
- [ ] **Step 6: Run** `pnpm test && pnpm tauri dev`. Expected: tests PASS. The window shows an empty garage. Switching language in the dev console (`applyLanguage('ar')`) flips the layout to RTL.
- [ ] **Step 7: Commit** `feat(app): shell, navigation stack, i18n with RTL`.

### Task 4: Form fields and the car form

**Files:**
- Create: `apps/client/src/ui/fields.tsx`, `src/ui/CarFormView.tsx`, `src/ui/BarList.tsx`
- Test: `src/ui/fields.test.tsx` (Vitest + `@testing-library/react` + `jsdom`, added as devDependencies; named here, so no need to ask)

**Interfaces:**
- Consumes: `carForm.ts` (moved, unchanged), `format.ts`.
- Produces the same component names and props as v1 at `v1-expo:src/ui/fields.tsx`: `TextField`, `NumberField`, `MoneyField`, `QuantityField`, `SelectField`, `DateField`, plus `CarFormView` and `BarList`. Only the rendering changes. Dates use `<input type="date">` and selects use `<select>`.

- [ ] **Step 1: Port `v1-expo:src/ui/fields.test.tsx`** to Testing Library for React (DOM). Keep every assertion: locale number parsing including Arabic-Indic digits, money minor units per currency decimals, quantity unit switching.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement the components** with Tailwind. Inputs get `dir="auto"`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): form fields and car form on the web`.

### Task 5: Garage, new car, car home, profile

**Files:**
- Create: `apps/client/src/screens/{Garage,NewCar,CarHome,Profile}.tsx`, `src/screens/screens.test.tsx`
- Behaviour reference: `v1-expo:src/app/index.tsx`, `car/new.tsx`, `car/[id]/index.tsx`, `car/[id]/profile.tsx`, and `v1-expo:src/screens-tests/{garage,carHome,archive}.test.tsx`

**Interfaces:**
- Consumes: `useApp`, `useNav`, the Task 4 components.
- Produces one screen component per `Screen` name, registered in `Shell.tsx`.

- [ ] **Step 1: Port the three v1 screen tests** to DOM Testing Library, rendering under `AppProvider` with `openTestDb()`. Keep their assertions: an empty garage shows the add call to action; adding a car lists it; archiving hides it and shows it under Archived; car home shows due items and the odometer.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement the four screens**, matching v1's content and actions.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(screens): garage, new car, car home and profile`.

### Task 6: Log, history, maintenance, reports

**Files:**
- Create: `apps/client/src/screens/{Log,History,Maintenance,Reports}.tsx`
- Behaviour reference: `v1-expo:src/app/car/[id]/{log/[kind],history,maintenance,reports}.tsx` and `v1-expo:src/screens-tests/{log,history,reports}.test.tsx`

**Interfaces:**
- Consumes: as Task 5, plus `Screen` `log` with `kind` and optional `recordId` (edit).

- [ ] **Step 1: Port the three v1 screen tests** with their assertions. Logging a fuel entry updates the odometer and history. Logging a service against an item resets its due point. Reports show the month totals and per-category bars from a seeded db.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement the four screens.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(screens): log, history, maintenance and reports`.

### Task 7: Settings and backup export/import

**Files:**
- Create: `apps/client/src/screens/Settings.tsx`, `src/data/backupFiles.ts` (rewrite with `plugin-dialog` `save`/`open` and `plugin-fs` `writeTextFile`/`readTextFile`, following `W/c/src/features/backup/backup.ts`), `src/data/fixtures/v1-backup.json`
- Test: `src/data/backup.test.ts` (extend), `src/screens/settings.test.tsx`

**Interfaces:**
- Consumes: `exportBackup`, `importBackup`, `changeCurrency`.
- Consumes from Task 13 (stubbed until then): `isSignedIn(): boolean`, exported from `src/sync/account.ts`. Create it now returning `false`.
- Produces: `saveBackupFile(db: Db): Promise<boolean>` (false if cancelled) and `openBackupFile(): Promise<unknown | null>`.

- [ ] **Step 1: Make the fixture.** Export a real backup from the owner's v1 app if one is available. Otherwise build one with v1's `exportBackup` in a test db holding two cars, each record kind, a service with service items, one soft-deleted record and every setting, then save it as `v1-backup.json`.
- [ ] **Step 2: Write the failing tests.**
  - `backup.test.ts › imports the v1 fixture`: every table's row count matches the fixture, and the soft-deleted record keeps `deleted_at`.
  - `settings.test.tsx › import is refused while signed in` (Review Focus 2): mock `isSignedIn` to `true`. The Import button is disabled, `settings.import_signed_in` is shown, and `importBackup` is not called.
  - `settings.test.tsx › currency is locked while signed in` (Review Focus 3): the same mock. The currency select is disabled, `settings.currency_signed_in` is shown, and `changeCurrency` is not called.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement `Settings.tsx`** from `v1-expo:src/app/settings.tsx`, plus the two locks. New en/ar strings:
  - `settings.import_signed_in`: "Sign out of sync to import a backup." / "سجّل الخروج من المزامنة لاستيراد نسخة احتياطية."
  - `settings.currency_signed_in`: "Sign out of sync to change the currency." / "سجّل الخروج من المزامنة لتغيير العملة."
- [ ] **Step 5: Run.** Expected: PASS. Then run a manual export and import round trip in `pnpm tauri dev`.
- [ ] **Step 6: Commit** `feat(settings): settings screen, backup files, sync locks`.

### Task 8: Notifications

**Files:**
- Create: `apps/client/src/notifications/notifier.ts`, `src/notifications/notifier.test.ts`
- Reference: `v1-expo:src/notifications/service.ts` (what it reads and how it uses `planNotifications` and `notification_log`), `W/c/src/app/mobile/reminders.ts` (plugin scheduling)

**Interfaces:**
- Consumes: `planNotifications(dues, docs, log, now): Plan` (moved, unchanged).
- Produces: `createNotifier(app: { db: Db; sender: Sender }): Notifier`, where `type Sender = { now(n: Notice): Promise<void>; schedule(n: Notice, at: string): Promise<void>; cancelAll(): Promise<void> }`. Also `tauriSender: Sender`.

- [ ] **Step 1: Port the cases of `v1-expo:src/notifications/service.test.ts`** to `notifier.test.ts` with a fake `Sender`: a due-soon item sends once; a logged item is not re-sent; a future date is scheduled at `NOTIFY_TIME`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement it.**
  - Android: `tauriSender.schedule` uses plugin-notification's `schedule: Schedule.at(...)`.
  - Desktop: `schedule` is a no-op, and `App.tsx` calls `reschedule()` on start and every hour while the app runs.
  - Both: `reschedule()` runs on start and after every write (`afterWrite`). Ask for notification permission on first run, with the v1 explanation text.
- [ ] **Step 4: Run.** Expected: PASS. Manually set a past due date in `pnpm tauri dev`, and a notification shows.
- [ ] **Step 5: Commit** `feat(notifications): due reminders on desktop and Android`.

### Task 9: Android build

**Files:**
- Create: `apps/client/src-tauri/gen/android/` with `pnpm tauri android init` (generated, committed like Waraqa's), `src-tauri/capabilities/mobile.json`
- Modify: `tauri.conf.json` (`bundle.android.minSdkVersion: 24`), the icons (`pnpm tauri icon src-tauri/icons/source/icon.png`)

- [ ] **Step 1:** `pnpm tauri android init`. Follow Waraqa's `docs/install-android.md` toolchain steps if anything is missing.
- [ ] **Step 2:** `pnpm tauri android dev` on the owner's phone or an emulator. Expected:
  - The app opens and a car can be added and logged.
  - The hardware back button closes the current screen, then exits at the garage.
  - Notifications fire.
  - Arabic renders in the bundled font.
- [ ] **Step 3: Transaction check on device** (Review Focus 1). Add a temporary dev-only button that runs a throwing transaction which inserts a car. Expected: no car appears. Remove the button afterwards.
- [ ] **Step 4: Commit** `build(android): Android project and mobile capabilities`.

### Task 10: Sync core, copied and adapted

**Files:**
- Copy from `W/c/src/`: `lib/hlc.ts` + test, `sync/files.ts` + test, `sync/merge.ts` + test, `sync/engine.ts` + test, `sync/transport/{transport,gdrive}.ts` + test → `apps/client/src/lib/` and `apps/client/src/sync/` (the same relative paths).
- Modify the copies only as follows.

**Interfaces:**
- Produces:
  - `type EntityType = 'car' | 'maintenanceItem' | 'record' | 'serviceItem' | 'settings' | 'keyring'`.
  - `merge(type, local, remote): { doc: Doc; conflict: null }`.
  - `createEngine(opts: EngineOptions)` and `Store`, `Cipher`, `Transport`, as in Waraqa.

- [ ] **Step 1: Adapt `files.ts` `PAYLOADS`.** Use Waraqa's camelCase field names for the columns (`created_at` → `createdAt`). Every field type matches the SQLite column: TEXT → string, REAL/INTEGER → number, nullable where the column is.
  - `car`: make, model, year, nickname, profileJson, archivedAt, createdAt, updatedAt, deletedAt.
  - `maintenanceItem`: carId, serviceType, name, intervalKm, intervalMonths, soonKm, soonDays, enabled (boolean), position, createdAt, updatedAt, deletedAt.
  - `record`: carId, kind, date, odometerValue, odometerUnit, amountMinor, dataJson, createdAt, updatedAt, deletedAt.
  - `serviceItem`: serviceId, maintenanceItemId, createdAt, updatedAt, deletedAt.
  - `settings`: loose object with `clocks`.
  - `keyring`: unchanged.
  - Remove `TAG_FIELD` and the note-specific code.
- [ ] **Step 2: Adapt `merge.ts`.** Drop `CONTENT_GROUP`, `bodyConflict` and the `Conflict` body type. Every field is its own clock key. Keep `merge` returning `conflict: null`, so `engine.ts` needs only type changes.
- [ ] **Step 3: Adapt the copied tests** to Carify entities. Keep every order-independence and idempotence test: shuffled and repeated inputs give the same result. Delete the note-body conflict tests.
- [ ] **Step 4: Run** `pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(sync): HLC, merge, engine and Drive transport from Waraqa`.

### Task 11: SQLite store for the engine

**Files:**
- Create: `apps/client/src/sync/store.ts`, `src/sync/store.test.ts`
- Modify: `src/data/migrations.ts`, appending migration 2 with the sync tables. Copy their DDL from `W/c/src-tauri/src/migrations.rs` (`outbox`, `sync_entities`, `sync_state`).
- Reference: `W/c/src/features/sync/store.ts`

**Interfaces:**
- Consumes: `Store`, `Entry`, `Row`, `SyncState` from Task 10, and `Db`.
- Produces:
  - `createSqliteStore(db: Db): Store`.
  - `COLUMNS`, the field ↔ column map per type for `cars`, `maintenance_items`, `records` and `service_items`.
  - `SYNCED_SETTINGS = ['currency', 'unit.length', 'unit.volume', 'unit.pressure', 'unit.temperature', 'unit.fuel_efficiency', 'soon_km', 'soon_days'] as const`.
  - `deviceId(db): Promise<string>`.
  - `resetSyncState(db): Promise<void>`.

- [ ] **Step 1: Write the failing tests** in `store.test.ts`, using `openTestDb()` + `migrate()`:
  - `rows() never contains device-local data`: seed `language`, `notification_log` and every synced setting. Expect the `settings` row's fields to equal exactly `SYNCED_SETTINGS`, and no row of any other type to hold a key outside `COLUMNS`.
  - `applyRemote writes a record whose car is missing` (Review Focus 4): the record row exists, and when the car is applied later the car home query finds both.
  - `a remote delete hides the row, a later remote restore shows it` (Review Focus 5): `deletedAt` set then cleared by a higher clock, checked through `CarRepository.list()`.
  - `saveLocal then outbox returns one envelope per entity`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement it** following Waraqa's `sqliteStore`, through `Db`:
  - The `settings` entity reads and writes only the `SYNCED_SETTINGS` keys.
  - Booleans are stored as 0/1.
  - Local changes are found by comparing tables with `sync_entities`, as Waraqa does.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(sync): SQLite store with a device-local guard`.

### Task 12: Engine on the in-memory transport, end to end

**Files:**
- Test: `apps/client/src/sync/twoDevices.test.ts`

- [ ] **Step 1: Write the test** `two devices converge`. Set up two `openTestDb()` dbs, each with `createSqliteStore`, and one shared `memoryTransport()`. Device A adds a car and a fuel record. Device B pulls, edits the car nickname and soft-deletes the record. A pulls. Expect both dbs to have equal `cars` and `records` (ignoring `rowid`), and A's history query to exclude the record.
- [ ] **Step 2: Run.** Expected: it passes, or it shows adapter bugs. Fix them in `store.ts` with a regression test each.
- [ ] **Step 3: Commit** `test(sync): two devices converge through the engine`.

### Task 13: Google sign-in, sync loop, Sync section

**Files:**
- Copy and adapt: `W/c/src-tauri/src/auth.rs` → `apps/client/src-tauri/src/auth.rs`. Change the keyring service name to `com.carify.app` and the redirect scheme to `com.carify.app`. Register its commands in `lib.rs`, and add `tauri-plugin-opener`, `tauri-plugin-deep-link` (Android), `keyring-core` plus the native stores, `tauri-plugin-single-instance` (desktop) and `tauri-plugin-http`, as in Waraqa's `Cargo.toml`.
- Copy and adapt: `W/c/src/features/sync/{account,sync}.ts` → `apps/client/src/sync/{account,loop}.ts`, and `SyncSection.tsx` → `src/screens/SyncSection.tsx`, placed inside Settings.
- Create: `apps/client/src-tauri/.env.example` (the same keys as Waraqa's `.env`, empty values), `docs/google-drive-setup.md` adapted from Waraqa's, with the project name "Carify" and package `com.carify.app`.
- Modify: `.gitignore` (`apps/client/src-tauri/.env`), the capabilities (http scoped to `https://www.googleapis.com/*` for `main`), and `tauri.conf.json` (`plugins.deep-link.mobile` with scheme `com.carify.app`).

**Interfaces:**
- Produces:
  - `signIn()`, `signOut()`, `isSignedIn(): boolean`, `accessToken(force: boolean)`. This replaces the Task 7 stub.
  - `startSync()`, `syncSoon()`, `syncNow()`, `stop()`, `useSyncStatus`.
  - `afterWrite` calls `syncSoon()`.
  - The loop's apply step ends with `notifications.reschedule()` and a version bump, so screens reload.

- [ ] **Step 1:** Port and adapt Waraqa's Rust auth tests. Run `cargo test`. Expected: PASS.
- [ ] **Step 2:** Run `pnpm test`. Expected: PASS. The Task 7 lock tests now mock the real `isSignedIn`.
- [ ] **Step 3: Owner action.** Create the Google Cloud project per `docs/google-drive-setup.md` and fill in `.env`. Stop and ask the owner if `.env` is missing.
- [ ] **Step 4: Real check.**
  - Sign in on Windows (`pnpm tauri dev`) and on Android (`pnpm tauri android dev`).
  - Add a car on one device. It appears on the other within 30 s of focusing it.
  - Sync status shows the account email.
  - Sign out keeps the data.
- [ ] **Step 5: Commit** `feat(sync): Google sign-in and background sync`.

### Task 14: End-to-end encryption

**Files:**
- Copy and adapt: `W/c/src-tauri/src/crypto.rs` with its tests (keyring service name `com.carify.app`), `W/c/src/crypto/cipher.ts`, `W/c/src/features/sync/EncryptionSection.tsx` → `apps/client/src/screens/EncryptionSection.tsx`
- Modify: `loop.ts`, passing `cipher: rustCipher` to `createEngine`. Also `store.ts` (`readKeyring` / `saveKeyring`, as in Waraqa) and `Cargo.toml` (`chacha20poly1305`, `argon2`).

- [ ] **Step 1:** Copy the engine's encryption tests from `W/c/src/sync/engine.test.ts` with the stand-in cipher, adapted to a Carify entity:
  - A locked device uploads nothing.
  - Turning encryption on re-queues every entity encrypted.
  - A payload moved to another id fails to decrypt.
- [ ] **Step 2:** Run `pnpm test && cargo test`. Expected: PASS.
- [ ] **Step 3: Real check.**
  - Turn encryption on, on Windows. The Android device shows locked until the passphrase is entered, then converges.
  - Download one `log/` file through the Drive API: its payloads are hex.
- [ ] **Step 4: Commit** `feat(sync): end-to-end encryption`.

### Task 15: Release builds and docs

**Files:**
- Create: `CLAUDE.md` in Waraqa's structure, for Carify's stack, layout, sync rules and commands. Also these docs, each adapted from Waraqa's file of the same name: `docs/user-guide.md`, `docs/stack-primer.md`, `docs/developer-setup.md`, `docs/install-desktop.md`, `docs/install-android.md`, `docs/sync-protocol.md`, `docs/development-workflow.md`. Plus ADRs: `docs/decisions/0001-tauri-rewrite.md`, `0002-db-adapter-transactions.md`, `0003-currency-lock.md`, `0004-ts-migrations.md`.
- Modify: `README.md` (what Carify is, screenshots placeholder, build and install links, MIT).

- [ ] **Step 1:** `docs/user-guide.md` covers:
  - Moving from v1: export a backup in v1, uninstall v1, install v2, import while signed out.
  - Set the currency before adding a second device.
  - Signing in and encryption.
- [ ] **Step 2:** `docs/install-android.md` covers making a new upload key (outside the repo), `keystore.properties` (git-ignored), `pnpm tauri android build --apk` and `--aab`, and registering the key's SHA-1 with the Android OAuth client.
- [ ] **Step 3:** Build `pnpm tauri build` (Windows NSIS installer) and both Android outputs. Expected: all three files are produced. Install the APK on the phone and the installer on Windows, and both start and sync.
- [ ] **Step 4:** `git grep -nE "expo|react-native|EAS" -- ':!docs/superpowers'`. Expected: no hits outside history notes.
- [ ] **Step 5: Commit** `docs: guides, ADRs and release builds for v2`.
