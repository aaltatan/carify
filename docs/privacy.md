# Privacy policy

Last updated: 2026-12-06

Carify is an app for Windows and Android that keeps a log of your cars. This page says what it
stores and where.

## The short version

- Carify has **no server**. The developer never receives your data.
- There are no ads, no analytics, no tracking and no crash reports.
- Your data is on your device. If you sign in to sync, a copy is also in **your own Google Drive**.

## What Carify stores on your device

Everything you enter: cars, maintenance schedules, records (services, fuel, charging, expenses,
odometer readings) and settings. It is kept in a database file on the device. You can use the
whole app this way, without an account and without the internet.

## Google Drive sync (optional)

Sync is off until you choose **Sign in with Google**. When you do, Carify asks Google for:

| Permission | What Carify does with it |
|---|---|
| Its own hidden app folder in your Google Drive (`drive.appdata`) | Stores your Carify data there so your other devices can read it. Carify cannot see any other file in your Drive. |
| Your email address (`openid`, `email`) | Shows which account is signed in. It stays on your device. |

- The app talks to Google directly from your device. Nothing passes through the developer.
- The sign-in tokens are kept in the device's secure storage (Windows Credential Manager, Android
  Keystore).
- Without encryption, the data in the app folder is readable by Google, like any file in your
  Drive. With **end-to-end encryption** on (Settings), it is encrypted on your device with a key
  made from your passphrase before it is uploaded. The passphrase is never uploaded.
- Google handles what it stores under its own [privacy policy](https://policies.google.com/privacy).

## Backup files

**Export backup** writes a file with all your Carify data to the place you choose. It is not
encrypted. Carify sends it nowhere.

## Notifications

Reminders are made on your device. No push service is used.

## Deleting your data

- **On a device:** uninstall the app. On Windows, also delete the folder `%APPDATA%\com.carify.app`.
- **In Google Drive:** Google Drive on the web → Settings → Manage apps → Carify → Options →
  Delete hidden app data.
- **Carify's access to your account:** <https://myaccount.google.com/connections> → Carify →
  Delete all connections.

## Children

Carify is not directed at children and collects no data from anyone.

## Changes and contact

Changes to this policy appear on this page with a new date. Questions:
[open an issue on GitHub](https://github.com/aaltatan/carify/issues).
