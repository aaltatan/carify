# Developer setup (Windows)

One-time setup to run and build Carify on a Windows PC. Run commands in **PowerShell**. After
installing something, close and reopen PowerShell so it picks up the new `PATH`.

| Tool | Needed for | Check |
|---|---|---|
| Visual Studio C++ build tools | Compiling Rust on Windows | `where link.exe` in a VS Developer prompt |
| WebView2 | Showing the UI | Built into Windows 11 |
| Rust (2024 edition, recent stable) | Tauri | `rustc --version` |
| Node.js (LTS) + pnpm | UI build | `node --version`, `pnpm --version` |
| Git | Version control | `git --version` |
| Android Studio + Java | Android app only | see [install-android.md](install-android.md) |

## 1. Microsoft C++ build tools

Download **Build Tools for Visual Studio** from <https://visualstudio.microsoft.com/downloads/>
and tick **Desktop development with C++**.

## 2. WebView2

Already part of Windows 11. On Windows 10 install the "Evergreen Bootstrapper" from
<https://developer.microsoft.com/microsoft-edge/webview2/>.

## 3. Rust

```powershell
winget install --id Rustlang.Rustup
```

## 4. Node.js and pnpm

```powershell
winget install --id OpenJS.NodeJS.LTS
```

```powershell
winget install --id pnpm.pnpm
```

## 5. Git

```powershell
winget install --id Git.Git
```

## 6. A Google account and the Google client IDs

Sync uses your Google Drive. Registering the app with Google is a one-time step in
[google-drive-setup.md](google-drive-setup.md); its result goes into
`apps/client/src-tauri/.env` (copy `.env.example`). The file is git-ignored. Without it the app
still builds and runs, but sign-in shows as unavailable.

## 7. Get the code and run it

```powershell
cd C:\Users\aaltt\dev\published\mobile\carify\apps\client
```

```powershell
pnpm install
```

```powershell
pnpm tauri dev
```

The first `pnpm tauri dev` compiles all the Rust libraries (including SQLite) and takes several
minutes. Later runs take seconds. Edits to the UI (`src/`) appear instantly; edits to Rust
(`src-tauri/`) restart the app by itself.

Run the checks any time:

```powershell
pnpm lint; pnpm typecheck; pnpm test
```

## Editor (optional)

**VS Code** with *rust-analyzer*, *Tauri*, *ESLint*, *Prettier* and *Tailwind CSS IntelliSense*
(the repo recommends them in `.vscode/extensions.json`).

## Troubleshooting

| Problem | Fix |
|---|---|
| `link.exe not found` or `MSVC` errors | Step 1 is missing: install the C++ workload. |
| `pnpm` or `cargo` "not recognized" | Reopen PowerShell; if still missing, reinstall that step. |
| Port 1420 already in use | Another `pnpm tauri dev` is still running. Close it. |
| Rust build fails after an update | Run `cargo clean` in `apps/client/src-tauri`, then retry. |
