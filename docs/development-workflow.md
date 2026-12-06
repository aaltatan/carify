# Development workflow and best practices

How work is done in this repo. Claude Code follows the binding rules in [CLAUDE.md §7](https://github.com/aaltatan/carify/blob/main/CLAUDE.md);
this page explains them for a human and adds the day-to-day routine.

## The routine

1. **One branch per piece of work.** `main` always holds working code. (The v2 rewrite lives on
   `v2-tauri`; v1 is the tag `v1-expo`.)
2. **Small commits** with [Conventional Commit](https://www.conventionalcommits.org/) messages:
   `feat(sync): ...`, `fix(backup): ...`, `docs: ...`. The bracket is the area.
3. **Run the checks** (below) before every commit.
4. **Review the change** before it lands: open the diff. Check that the files touched match what
   was asked, that tests were added, and that no secrets appear.
5. **Record big decisions** as an ADR in [decisions/](decisions/).
6. **Update docs in the same change** whenever setup, build, install or behavior changes.

## Checks

| Where | Command | What it catches |
|---|---|---|
| `apps/client` | `pnpm lint` | Bug patterns and style problems in TypeScript |
| `apps/client` | `pnpm typecheck` | Type errors |
| `apps/client` | `pnpm test` | Broken logic (sync, merge, clocks, migrations, units, reports) |
| `apps/client/src-tauri` | `cargo clippy` | Bug patterns in Rust |
| `apps/client/src-tauri` | `cargo test` | Broken Rust logic (sign-in, encryption, database) |

`pnpm format` rewrites the TypeScript in the house style (Prettier).

## Code rules, in plain words

**Correctness and safety**
- **Never lose data.** Deleting sets `deletedAt` and the row stays; sync merges instead of overwriting.
- **Check all data at the edges.** Anything from the database, the network, a Tauri event or a
  backup file goes through a Zod schema first.
- **TypeScript `strict`, no `any`.**
- **Every sync or merge bug fix comes with a test** that would have caught it.

**Architecture**
- **`src/sync/` is pure TypeScript**, with no Tauri code, so it's tested without starting the app.
  `twoDevices.test.ts` runs two devices through the real engine and checks they converge.
- **Database changes only through a new migration** in `src/data/migrations.ts`. Never edit one
  that has already run, or existing installs break ([ADR 0004](decisions/0004-ts-migrations.md)).
- **One database connection, serialized** ([ADR 0002](decisions/0002-db-adapter-transactions.md),
  [ADR 0005](decisions/0005-own-sqlite-module.md)).
- **One writer per file** in the Drive app folder.
- **Drive holds only sealed envelopes**; nothing outside the merge code reads `payload`.

**Security**
- **No secrets in Git:** `.env`, `*.jks`, `*.keystore`, `keystore.properties`. The Google client IDs
  live in `apps/client/src-tauri/.env` (template `.env.example`).
- **Tokens and the encryption key live only in OS secure storage**, handled by Rust. Never in the
  database, logs or UI.
- **Least access to Drive:** only the app's own folder.

**Arabic and languages**
- **Every user-facing string goes through i18n** (English + Arabic).
- **Logical CSS only** (`ms-`, `pe-`, `start-`, `text-start`), never `ml-`/`right-`.

**Dependencies:** ask before adding one not listed in [CLAUDE.md §2](https://github.com/aaltatan/carify/blob/main/CLAUDE.md).

**Code style:** a blank line after each statement or small group, before `return`, and around
every block (`if`, `for`, `while`, `try`, `switch`).

## Never commit

| File | Why |
|---|---|
| `*.jks`, `*.keystore`, `keystore.properties` | Android signing key and password |
| `.env`, `*.local` | Local secrets and settings |
| `node_modules/`, `target/`, `dist/` | Build output, regenerated on demand |
| `*.db` | Your personal database |

## App icon

The logo is one file, `apps/client/src-tauri/icons/source/icon.svg`. After editing it, regenerate
every Windows and Android icon from `apps/client`, then delete the `src-tauri/icons/ios` folder
it creates (Carify has no iOS build):

```powershell
pnpm tauri icon src-tauri/icons/source/icon.svg
```

## Releases

1. Pick the version (e.g. `0.2.0`) and set it in `apps/client/package.json`,
   `apps/client/src-tauri/tauri.conf.json` and `apps/client/src-tauri/Cargo.toml`. Android takes
   it from `tauri.conf.json`, and it must go **up** or phones refuse the update.
2. Add a section for the version at the top of `CHANGELOG.md` (what was added, changed and fixed,
   in words a user understands) and its link at the bottom.
3. Build: [Windows](install-desktop.md) (`pnpm tauri build`) and [Android](install-android.md)
   (`pnpm tauri android build --apk --target aarch64`, signed with your upload key).
4. Commit the version change and push.
5. Create the GitHub release with the installer and APK, and paste the changelog section into its notes:

```powershell
$v = "0.2.0"
Copy-Item "apps\client\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release.apk" "Carify_$v.apk"
gh release create "v$v" --title "Carify $v" --generate-notes `
  "apps\client\src-tauri\target\release\bundle\nsis\Carify_${v}_x64-setup.exe" "Carify_$v.apk"
Remove-Item "Carify_$v.apk"
```

6. In `README.md`, change the version and both file links in the **Download** table to the new
   version, then commit and push.

## Documentation site

<https://aaltatan.github.io/carify/> is the `docs/` folder of `main`, built by GitHub Pages
(Jekyll; the theme and the menu are in `docs/_config.yml`). Pushing to `main` updates it within a
minute or two. A new page needs an entry in `docs/_config.yml` to get a menu name and position.
`docs/superpowers/` is left out of the site.

(The APK path may differ with `--target aarch64`; check with the `Get-ChildItem` command in
[install-android.md](install-android.md).)
