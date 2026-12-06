# Changelog

What changed in each version of Carify. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow
[Semantic Versioning](https://semver.org/).

## [0.1.0] - not released yet

The first release. Carify was rewritten with Tauri 2 for Windows and Android; it replaces the
Expo / React Native app kept at the Git tag `v1-expo`
([ADR 0001](docs/decisions/0001-tauri-rewrite.md)).

### Added

- **Garage:** several cars, each with a profile (make, model, year, VIN, plate, specification,
  tires, insurance and registration, purchase info). Cars can be archived and restored.
- **Maintenance:** an editable preset schedule per car with intervals in km, months or both. An
  item is due at whichever comes first, with "due soon" and "overdue" states. A car bought used
  starts with its unlogged items marked unknown.
- **Timed reminders:** items that repeat every N days, weeks or months at a set time and stay due
  until confirmed with "Done".
- **Estimated dates:** a km due point shows the date you will probably reach it, from your
  driving rate.
- **Records:** service, fuel, charging, expense and odometer entries. Entries can be edited, and
  the history filters by kind and shows details.
- **Reports:** totals per month, year and category, cost per km, fuel price and fuel efficiency,
  for one car or all cars.
- **Export:** a car's records as CSV, and a printable service history sheet.
- **Notifications:** maintenance, document and "update the km" reminders, with a chosen time and
  lead days. Android schedules them; Windows checks on start and every hour.
- **Sync through your own Google Drive:** offline first, field-level merge between devices, no
  server. Optional end-to-end encryption with a passphrase.
- **Backup:** export and import a backup file. Backups from version 1 import.
- **English and Arabic,** with a full right-to-left layout.
- **Windows installer** (per user, no admin) and **Android APK** (Android 7.0 or newer, 64-bit ARM).

### Known limits

- The Windows installer is not code-signed, so SmartScreen warns before it runs.
- There is no automatic update: install a newer version over the old one.
- On Android, version 1 must be uninstalled first (export a backup before that).

[0.1.0]: https://github.com/aaltatan/carify/releases/tag/v0.1.0
