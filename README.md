# Carify

A personal app for looking after your cars, on **Windows** and **Android**. It keeps each car's
profile, tells you when maintenance is due (by kilometers or by date, whichever comes first),
reminds you of regular checks at a set time (every N days, weeks or months) until you mark them
done, and tracks every payment: services, fuel, charging, insurance, parking and the rest. Reports
show spending per car or for all cars, cost per km and fuel trends; a car's entries export to CSV,
and its service history to a page you can print when you sell it. It works offline, speaks English
and Arabic (full right-to-left layout), and syncs between your devices through **your own Google
Drive**. There is no server of ours, and you can turn on end-to-end encryption so Google only
stores scrambled data.

## Download

Version **0.1.0** ([what's new](CHANGELOG.md), [all releases](https://github.com/aaltatan/carify/releases)):

| Platform | File | How to install |
|---|---|---|
| Windows 10 / 11 | [Carify_0.1.0_x64-setup.exe](https://github.com/aaltatan/carify/releases/download/v0.1.0/Carify_0.1.0_x64-setup.exe) | [Install on Windows](https://aaltatan.github.io/carify/install-desktop.html) |
| Android 7.0+ (64-bit ARM) | [Carify_0.1.0.apk](https://github.com/aaltatan/carify/releases/download/v0.1.0/Carify_0.1.0.apk) | [Install on Android](https://aaltatan.github.io/carify/install-android.html) |

- Windows SmartScreen warns because the installer isn't code-signed: **More info → Run anyway**.
- Google sign-in is still in testing, so only the developer's test users can sync for now.
  Everything else works without an account.

## Documentation

**<https://aaltatan.github.io/carify/>**: the [user guide](https://aaltatan.github.io/carify/user-guide.html)
(including moving over from the old v1), the install guides and the
[privacy policy](https://aaltatan.github.io/carify/privacy.html). The same pages are in [docs/](docs/).

## For developers

Everything is in `apps/client` (Tauri 2 + React + TypeScript + Tailwind, Rust shell).

- Tools and one-time setup: [docs/developer-setup.md](docs/developer-setup.md)
- Registering a build with Google: [docs/google-drive-setup.md](docs/google-drive-setup.md)
- What each technology is: [docs/stack-primer.md](docs/stack-primer.md)
- Daily routine, rules and releases: [docs/development-workflow.md](docs/development-workflow.md)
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
