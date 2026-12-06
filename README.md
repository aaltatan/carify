# Carify

A personal app for looking after your cars, on **Windows** and **Android**. It keeps each car's
profile, tells you when maintenance is due (by kilometers or by date, whichever comes first),
reminds you of regular checks at a set time (every N days, weeks or months) until you mark them
done, and tracks every payment: services, fuel, charging, insurance, parking and the rest. A car bought
used starts with its maintenance history marked unknown until you log what was done. Reports show
spending per car or for all cars, cost per km and fuel trends; a car's entries export to CSV, and
its service history to a page you can print when you sell it. It works
offline, speaks English and Arabic (full right-to-left layout), and syncs between your devices
through **your own Google Drive**. There is no server of ours, and you can turn on end-to-end
encryption so Google only stores scrambled data.

> Screenshots: _placeholder, to be added._

## Install

Download the Windows installer or the Android APK from the
[latest release](https://github.com/aaltatan/carify/releases/latest). The documentation is also a website:
<https://aaltatan.github.io/carify/>. Changes per version: [CHANGELOG.md](CHANGELOG.md).

- Windows: [docs/install-desktop.md](docs/install-desktop.md)
- Android: [docs/install-android.md](docs/install-android.md)
- Using the app, and moving over from the old v1: [docs/user-guide.md](docs/user-guide.md)

## Before first use (owner's to-do list)

Some steps need your Google account, your phone or your signature, so they can't be done in the code.
Steps 1 to 3 were done for 0.1.0 (Google Cloud project `carify-516917`); 4 and 5 are still open.

1. **Create the Google Cloud project and the `.env` file.** Follow
   [docs/google-drive-setup.md](docs/google-drive-setup.md), then copy
   `apps/client/src-tauri/.env.example` to `.env` (same folder) and fill in the three client values.
   Without them the app builds and works, but sign-in shows as unavailable.
2. **Create the Android upload key and register its SHA-1** with the Android OAuth client
   ([docs/install-android.md](docs/install-android.md), Parts B and E).
3. **Build the release files** (signed APK and AAB, Windows installer) and install them.
4. **Run the device checks** on a real phone: sign-in, notifications, back button, Arabic layout,
   backup export and import ([docs/install-android.md](docs/install-android.md), "Device checks").
5. **Do the real sign-in and encryption check on both platforms:** sign in on Windows and
   Android with the same account, add a record on one and see it on the other, turn on
   encryption, unlock the second device with the passphrase, and confirm records still sync.

## For developers

Everything is in `apps/client` (Tauri 2 + React + TypeScript + Tailwind, Rust shell).

- Tools and one-time setup: [docs/developer-setup.md](docs/developer-setup.md)
- What each technology is: [docs/stack-primer.md](docs/stack-primer.md)
- Daily routine and rules: [docs/development-workflow.md](docs/development-workflow.md)
- How sync works: [docs/sync-protocol.md](docs/sync-protocol.md)
- Why things are the way they are: [docs/decisions/](docs/decisions/)
- Rules for Claude Code: [CLAUDE.md](CLAUDE.md)

```bash
cd apps/client
pnpm install
pnpm tauri dev          # run on Windows
pnpm lint && pnpm typecheck && pnpm test
```

Version 1 (Expo / React Native) is kept at the Git tag `v1-expo`.

## License

MIT, see [LICENSE](LICENSE).
