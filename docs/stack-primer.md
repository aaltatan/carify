# Stack primer

You don't need to know any of these tools to use or own this project. This page explains what each
piece is, why it's here and where it lives, so the rest of the docs make sense.

## The big picture

```
 Windows PC                                Android phone
┌──────────────────────────────┐          ┌──────────────────────────┐
│ Carify desktop app           │          │ Carify Android app       │
│  ┌────────────────────────┐  │          │  (same code, phone size) │
│  │ UI: React + Tailwind   │  │          │                          │
│  │ (runs in a WebView)    │  │          │                          │
│  ├────────────────────────┤  │          │                          │
│  │ Shell: Tauri (Rust)    │  │          │                          │
│  │ database, sign-in, keys│  │          │                          │
│  ├────────────────────────┤  │          ├──────────────────────────┤
│  │ Local DB: SQLite       │  │          │ Local DB: SQLite         │
│  └───────────┬────────────┘  │          └────────────┬─────────────┘
└──────────────┼───────────────┘                       │
               │      HTTPS: upload changes / download │
               └──────► Your Google Drive ◄────────────┘
                   (Carify's hidden app folder)
```

- **One codebase, two apps.** The same React UI and Rust shell build into a Windows installer and
  an Android `.apk`.
- **Every device has its own full copy of your data** in a small database file, so the app works
  with no internet. When online, it quietly swaps changes through your Google Drive.
- **There's no server of our own.** Each device signs in to your Google account and keeps its
  changes in a hidden app folder in your Drive. Each device writes only its own files and reads
  the others', so they never overwrite each other.
- **Google Drive only stores the changes.** It never needs to read your data, so you can turn on
  end-to-end encryption.

## The pieces

### On your devices (`apps/client/`)

| Tool | What it is | Why it's here |
|---|---|---|
| **Tauri 2** | A framework where the UI is a web page and the "engine" is Rust. | Small, fast apps (a few MB, unlike Electron's 100+ MB). Builds for Windows and Android from one codebase. |
| **Rust** | A language that compiles to fast native code. | Tauri's engine. Our Rust (`src-tauri/src/`) runs the database (`db.rs`), Google sign-in (`auth.rs`) and encryption (`crypto.rs`). |
| **WebView2** | Microsoft Edge's engine, built into Windows 11. | Tauri draws the UI with it. Android uses its own built-in WebView. |
| **React** | A library for building user interfaces from components. | Everything you see. |
| **TypeScript** | JavaScript with types, so many mistakes are caught before the code runs. | All UI, domain and sync code, in `strict` mode. |
| **Vite** | A build tool and dev server for web code. | Bundles the UI, reloads it instantly while developing. |
| **Tailwind CSS** | Styling written as short class names right in the markup. | Fast, consistent styling. Only "logical" classes (`ms-`, `pe-`, `start-`) so the layout mirrors for Arabic. |
| **SQLite** | A database that is a single file on disk. | Each device's cars and records, plus the unsent changes and sync state. |
| **rusqlite** | A Rust library that includes SQLite. | Our own small database module. We don't use Tauri's SQL plugin: see [ADR 0005](decisions/0005-own-sqlite-module.md). |
| **Zustand** | A tiny state library for React. | Short-lived UI state. The database stays the source of truth. |
| **Zod** | Checks that data has the shape we expect. | Anything read from the database, the network or a backup file is checked first, so bad data can't crash the app or corrupt records. |
| **i18next** | Translation library. | Every visible string exists in English and Arabic. |

### In the cloud

| Tool | What it is | Why it's here |
|---|---|---|
| **Google Drive** | Google's cloud storage; 15 GB free per account. | Holds the change files devices swap, in a hidden folder only Carify can see. Each user uses their own, so there's nothing for us to host or pay for. |
| **Google Cloud project + OAuth clients** | A free one-time setup in Google's console that gives the app its IDs. | Lets users sign in and give the app access to its own folder (and nothing else). |
| **OAuth + PKCE** | The standard "Sign in with Google" flow, in your browser. | The app never sees your password. PKCE is a one-time secret made for each sign-in, so a stolen reply is useless to anyone else. Tokens live in Windows Credential Manager / Android Keystore. |

### Tools you run (not shipped in the app)

| Tool | What it does |
|---|---|
| **pnpm** | Installs JavaScript libraries and runs scripts (`pnpm tauri dev`). |
| **cargo** / **rustup** | Rust's build tool and installer. Tauri calls cargo for you. |
| **Vitest** | Test runner for the TypeScript code (it also runs the real database migrations). |
| **ESLint** / **Prettier** / **clippy** | Catch bugs and keep code formatting consistent. |
| **Gradle** | Android's build tool, version pinned to 9.6.1. Runs by itself. |
| **Git** | Tracks every change, so anything can be reviewed or undone. |
| **Android Studio** | Only needed for its Android SDK, build tools and Java. |

## How a change flows (simplified)

1. You save a fuel record. It is written to the local database.
2. A moment later the sync engine notices the table changed and puts it in the **outbox**.
3. About 1.5 seconds after you stop, the app **pushes** the outbox: it uploads a new numbered
   file to Google Drive.
4. Your other device **pulls** every 30 seconds (and when you open it): it downloads the new
   files and applies them to its own database.
5. If both devices edited the same record while offline, the app **merges** them field by field;
   for a field changed on both, the later change wins.

## Glossary

| Term | Meaning |
|---|---|
| **ADR** | Architecture Decision Record: a short note in `docs/decisions/` explaining one decision and why. |
| **AAB** | Android App Bundle, the upload format for Google Play. The `.apk` is what you install directly. |
| **App folder** | A hidden folder in your Google Drive only this app can access (`appDataFolder`). You can delete it in Drive → Settings → Manage apps. |
| **Capability** | A Tauri permission file (`src-tauri/capabilities/`) that says what the app may do. |
| **Credential Manager** | Windows' built-in safe for passwords and tokens. |
| **Deep link** | An address like `com.carify.app:/oauth2redirect` that opens an app instead of a web page; the phone's sign-in uses it to come back. |
| **Developer Mode** | A Windows setting that lets programs make symbolic links. The Android build needs it. |
| **E2EE** | End-to-end encryption: data is encrypted on your device, so Drive only sees scrambled bytes. |
| **Envelope** | The wrapper every synced record travels in: id, type, clock, deleted flag, payload. |
| **HLC** | Hybrid logical clock: a timestamp that still orders changes correctly when device clocks disagree. |
| **Keystore** | The file holding the key that signs your Android app (the "upload key"). Lose it and you can't update the installed app. |
| **Migration** | A numbered script that changes the database structure. Never edited once applied. |
| **Outbox** | The local list of changes not yet uploaded. |
| **Passphrase** | The password you choose for encryption. It can't be recovered. |
| **Payload** | The actual data inside an envelope (a car's fields, a record's fields...). |
| **Pull / push** | Download the other devices' changes / upload yours. |
| **Snapshot** | A file holding every record at one moment, so a new device doesn't replay all history. |
| **RTL** | Right-to-left text, as in Arabic. |
| **SHA-1 fingerprint** | A short code identifying the key an Android app is signed with; Google uses it to recognize the app for sign-in. |
| **Tombstone** | A "this was deleted" marker so other devices learn about the deletion. In Carify it is the `deletedAt` field on a row that stays in place. |
| **WebView** | A browser engine embedded inside an app window. |
