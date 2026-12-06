# Install the desktop app (Windows)

There's no app store involved. Either download the installer, or build it yourself from the code.

## Download (easiest)

1. Open the [latest release](https://github.com/aaltatan/carify/releases/latest) and download
   `Carify_<version>_x64-setup.exe`.
2. Continue at [3. Install](#3-install).

## Build it yourself: before you start

Finish [developer-setup.md](developer-setup.md). For sign-in to work, also do
[google-drive-setup.md](google-drive-setup.md) and fill in `apps/client/src-tauri/.env` **before**
building: the client IDs are baked into the build.

## 1. Build the installer

```powershell
cd C:\Users\aaltt\dev\published\mobile\carify\apps\client
```

```powershell
pnpm install
```

```powershell
pnpm tauri build
```

This makes an optimized release build; it takes several minutes the first time.

## 2. Find the installer

```powershell
Get-ChildItem .\src-tauri\target\release\bundle -Recurse -Include *.exe, *.msi
```

- `bundle\nsis\Carify_<version>_x64-setup.exe`: **use this one.** Installs for your Windows user
  only, no admin needed. It is a single file; copy it to any other Windows PC to install there too.
- `bundle\msi\Carify_<version>_x64_en-US.msi`: an alternative for all users (needs admin;
  you don't need it).

## 3. Install

1. Double-click the setup `.exe`.
2. Windows SmartScreen may say **"Windows protected your PC"**. That's because the installer isn't
   signed with a paid code-signing certificate, not because anything is wrong. Click **More info →
   Run anyway**.
3. Follow the installer. Carify appears in the Start menu.

## 4. First run

- Set Settings → Currency **before** you sign in to sync or add a second device
  ([user-guide.md](user-guide.md)).
- To sync: Settings → Google Drive sync → **Sign in with Google**.
- Only one copy runs at a time; starting it again focuses the open window.
- Notifications on Windows: Carify checks when it starts and every hour while it's running, so
  keep it open (or start it with Windows) if you want reminders.

## Updating

Download or build the new installer and run it. It replaces the old version and **keeps your
data**. There is no auto-update. Releases are made as described in
[development-workflow.md](development-workflow.md).

## Where your data lives

| What | Where |
|---|---|
| The app | `%LOCALAPPDATA%\Carify\` |
| The database and settings | `%APPDATA%\com.carify.app\` |

Copying the data folder while the app is closed is a full local backup; **Settings → Export
backup** is the friendlier way.

## Uninstall

**Settings → Apps → Installed apps → Carify → Uninstall.** The data folder stays behind on purpose;
delete it by hand if you want everything gone. Sign-in and encryption keys are in Windows
Credential Manager under `com.carify.app` and can be removed there.

## Troubleshooting

| Problem | Fix |
|---|---|
| Sign-in shows as unavailable | The build had no `.env` with the client IDs. Add it and rebuild. |
| No reminders | The app isn't running. Start it; it checks on start and hourly. |
| App won't start after an update | Uninstall, reinstall. Your data in `%APPDATA%` is kept. |
