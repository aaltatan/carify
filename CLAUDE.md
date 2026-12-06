# CLAUDE.md — Carify: a car log that syncs through your own Google Drive

> Goal: a personal app for looking after one's cars on **Windows** and **Android**. It records each
> car, says when maintenance is due (by km or by date, whichever comes first), and tracks every
> payment. Data syncs between the owner's devices through their own **Google Drive** (no server of
> ours). Version 2 is a rewrite of the Expo/React Native v1 (tag `v1-expo`), see
> [ADR 0001](docs/decisions/0001-tauri-rewrite.md).

---

## 1. Product summary

- **Garage:** several cars, each with a profile (make, model, year, VIN, plate, specification,
  tires, insurance and registration, purchase info). Only make, model and year are required.
- **Maintenance tracker:** each car gets an editable preset schedule. An item has an interval in
  km, in months, or both. Logging a service resets the next due point. Status: OK, due soon, overdue.
  An item can instead be a **timed reminder** (every N days, weeks or months at a set time): due at
  each of its times until confirmed with "Done" ([ADR 0007](docs/decisions/0007-timed-reminders.md)).
- **Records:** service, fuel, charging, expense, odometer reading. Amounts are integer minor units
  (cents); quantities keep their unit and display in the user's preferred unit.
- **Reports:** totals per month/year/category, cost per km, fuel efficiency.
- **Notifications:** Android schedules them as local notifications. Desktop checks on start and
  hourly. `notification_log` (what was already notified) is per device. km due points get an
  estimated date from the driving rate that can schedule "due soon" ([ADR 0008](docs/decisions/0008-estimated-due-dates.md)),
  and a car with km items gets a "update the km" reminder after `km_nudge_days` without a reading.
- **Arabic first-class:** Arabic/English UI, full RTL layout, bundled Arabic font.
- **Offline first:** every device works fully offline and syncs in the background when Drive is
  reachable. Deleting is always soft (`deletedAt`); the app never hard-deletes rows.

## 2. Tech stack (decided, don't change without asking)

| Layer | Choice |
|---|---|
| Client shell | **Tauri 2** (Rust), targets Windows + Android (`com.carify.app`, minSdk 24) |
| Client UI | **React + TypeScript (strict) + Vite + Tailwind CSS** |
| Client storage | **SQLite via our own `src-tauri/src/db.rs`**: `rusqlite` (bundled), one connection behind a Mutex, `PRAGMA foreign_keys = OFF`. Not `tauri-plugin-sql`, see [ADR 0005](docs/decisions/0005-own-sqlite-module.md) |
| Migrations | TypeScript (`src/data/migrations.ts`, `PRAGMA user_version`), so Vitest runs the same SQL, see [ADR 0004](docs/decisions/0004-ts-migrations.md) |
| Client state | Zustand (UI state) + repositories over SQLite (source of truth) |
| Validation | **Zod** at every boundary: SQLite rows read by sync, network, Tauri events, backup files |
| Encryption | Rust crates `chacha20poly1305` and `argon2` (`src-tauri/src/crypto.rs`) |
| HTTP | `tauri-plugin-http` (requests leave from Rust, no CORS) |
| Tauri plugins | log, fs + dialog (backup files), http, notification, opener, single-instance (desktop), deep-link (Android) |
| Cloud storage | **Google Drive `appDataFolder`** via the Drive v3 REST API, no server of our own |
| Sign-in | Google OAuth, auth code + **PKCE**, handled in Rust (`auth.rs`). Windows: Desktop-app client with a `127.0.0.1` loopback; Android: Android client with the `com.carify.app:/oauth2redirect` deep link. Secrets in OS secure storage (`keyring-core` + Credential Manager / Android Keystore) |
| JS tooling | pnpm, ESLint, Prettier, Vitest |

## 3. Repository layout

```
carify/
├── CLAUDE.md
├── README.md
├── CHANGELOG.md               # one section per released version
├── docs/                      # also the GitHub Pages site (aaltatan.github.io/carify)
│   ├── _config.yml            # site theme and menu
│   ├── index.md               # site home page
│   ├── privacy.md             # privacy policy
│   ├── user-guide.md          # how to use the app, moving from v1, "Before first use"
│   ├── decisions/             # ADRs (0001-0008)
│   ├── sync-protocol.md       # full sync details; keep in step with §6
│   ├── google-drive-setup.md  # register the app with Google (OAuth clients)
│   ├── stack-primer.md        # what each technology is (for a non-expert owner)
│   ├── developer-setup.md     # one-time Windows toolchain setup
│   ├── install-desktop.md     # build + install the Windows app
│   ├── install-android.md     # Android toolchain, upload key, build + sideload
│   ├── development-workflow.md
│   └── superpowers/           # history: v1 and rewrite plans and specs
└── apps/client/
    ├── src/
    │   ├── app/               # shell, navigation
    │   ├── screens/           # Garage, CarHome, Log, Maintenance, Reports, Settings, ...
    │   ├── domain/            # schemas, units, money, dates, maintenance due logic (pure)
    │   ├── data/              # db.ts adapter, migrations.ts, repositories, backup.ts
    │   ├── sync/              # PURE TS sync engine + merge + store + cipher; transport/gdrive.ts
    │   ├── notifications/     # planner (pure) and notifier (platform)
    │   ├── providers/         # AppProvider, prefs
    │   ├── i18n/              # en / ar
    │   ├── lib/               # hlc.ts
    │   └── ui/                # shared components
    └── src-tauri/
        ├── src/               # lib.rs, db.rs, auth.rs, crypto.rs, main.rs
        ├── capabilities/      # least-privilege permissions
        ├── .env.example       # Google client IDs template (.env is git-ignored)
        └── gen/android/       # generated Android project (Gradle wrapper pinned to 9.6.1)
```

## 4. Data and the database adapter

- IDs are UUIDs made on the client; timestamps are ISO text; money is integer minor units.
- Every synced table has `created_at`, `updated_at`, `deleted_at`. `PRAGMA foreign_keys = OFF`
  (sync can deliver a child before its parent).
- **One connection, serialized.** Rust holds a single connection behind a Mutex. In JS every call
  goes through one `serial()` queue, and a transaction passes a `tx` handle to its statements
  ([ADR 0002](docs/decisions/0002-db-adapter-transactions.md)).
- **Currency is locked while signed in to sync** ([ADR 0003](docs/decisions/0003-currency-lock.md)):
  amounts are stored without a currency, so two devices with different currencies would mix them.
- **Backup import** only works while signed out. v1 backups import.
- **Synced settings** are `SYNCED_SETTINGS` in `src/sync/store.ts` (currency, units, `soon_km`,
  `soon_days`). `language` and the notification settings (`notify_time`, `doc_lead_days`,
  `km_nudge_days`) stay per device. `notification_log`, `outbox`, `sync_entities` and
  `sync_state` are device-local and never in a payload.

## 5. Sync protocol (summary)

Full details in [docs/sync-protocol.md](docs/sync-protocol.md).

- Entity types: `car`, `maintenanceItem`, `record`, `serviceItem`, `settings` (one fixed id),
  `keyring` (one fixed id). An envelope is `{ id, type, hlc, deleted, encrypted, payload }`.
- **One writer per file.** Files in the Drive app folder: `devices/<id>.json`,
  `log/<id>/<seq, 10 digits>.json`, `snapshots/<id>.json`. A device writes and deletes only its own.
- Push is debounced, never rejected; pull lists `log/` and reads each other device's next batches in order.
- **Merge** is field-level last-writer-wins by hybrid logical clock, pure functions in `sync/merge.ts`.
  Same result on every device, in any order, applied once or many times. No Carify field needs a conflict copy.
- **Forward compatibility** ([ADR 0006](docs/decisions/0006-forward-compatibility.md)): unknown entity
  types are skipped; records with an unknown `kind` are skipped entirely; unknown fields are dropped
  together with their clocks (for settings, keys outside `SYNCED_SETTINGS`); deletes travel as
  `deletedAt`, so a tombstone leaves the row in place.
- **Encryption** is opt-in. A **locked** device (encryption on, no key) never uploads, snapshots
  included: `seal` throws `Locked`.
- Nothing outside the merge code reads `payload`.

## 6. Commands

```bash
cd apps/client
pnpm install
pnpm tauri dev                 # Windows desktop
pnpm tauri android dev         # Android (device/emulator)
pnpm test                      # Vitest
pnpm lint && pnpm typecheck
cd src-tauri && cargo clippy && cargo test

# release builds
pnpm tauri build                              # Windows NSIS installer
pnpm tauri android build --apk --target aarch64
pnpm tauri android build --aab --target aarch64
```

## 7. Conventions & rules for Claude Code

- **Ask before adding a dependency** that isn't listed in §2. Prefer official Tauri plugins.
- TypeScript `strict`, no `any`. Validate every boundary with Zod.
- **Code style (TS/TSX):** a blank line after each statement or small group of closely related
  lines; always a blank line before `return` and before and after every block (`if`, `for`, `while`,
  `try`, `switch`), unless it is the first line of its block.
- **Tailwind logical utilities only** (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `text-start`), never `ml-`/`mr-`/`left-`/`right-`.
- Every user-facing string goes through i18n (en + ar). Bundle an Arabic-capable font.
- `sync/` stays pure TypeScript with injected adapters. Every sync or merge bug fix comes with a regression test.
- A device writes only its own files in the Drive app folder. Never touch another device's files.
- OAuth tokens and the master key live only in OS secure storage, handled in Rust. Never in SQLite, logs, the UI or Git.
- Google client IDs come only from the git-ignored `apps/client/src-tauri/.env`; commit `.env.example` only.
- Database changes always go through a **new** migration in `migrations.ts`. Never edit an applied one.
- Before each commit, in `apps/client`: `pnpm lint && pnpm typecheck && pnpm test` (plus `cargo clippy` / `cargo test` when Rust changed).
- Small focused commits, conventional messages (`feat(sync): ...`, `fix(backup): ...`).
- Record significant decisions as short ADRs in `docs/decisions/NNNN-title.md`.
- **Documentation is part of done.** The owner is new to this stack: any change to setup, build,
  install or user-visible behavior updates `README.md` and the matching file in `docs/` in the same change.

## 8. Platform notes

- **Android:** package `com.carify.app`, minSdk 24, Gradle wrapper pinned to 9.6.1. Release signing
  reads the git-ignored `gen/android/keystore.properties`. Notifications are scheduled by Android.
- **Windows:** NSIS installer, per-user. Notifications are checked on start and hourly while the app runs.
