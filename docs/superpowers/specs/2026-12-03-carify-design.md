# Carify: design

Date: 2026-12-03

## Intent

Carify is a personal Android app for looking after one's cars. It records what each car is and how
it is built, says when maintenance is due by kilometers or by date (whichever comes first), and
tracks every payment made on the car. It is built for the owner first and should be publishable on
the Play Store later.

The domain was already modelled in Python at `C:\Users\aaltt\dev\inprogress\car-care`
(`car_care/domain`, pydantic, with tests). That project is the **reference spec** for Carify. It is
not imported or run.

## Goals (v1)

1. **Garage**: several cars per install. Add, edit, archive, pick the active car.
2. **Car profile**: make, model, year, nickname, VIN, license plate, specification (engine, fuel,
   battery, body, transmission, drivetrain, dimensions, horsepower), tires and pressures, insurance
   and registration, purchase info. Everything except make, model and year is optional, as in
   car-care.
3. **Maintenance tracker**:
   - Each car gets a **preset, editable schedule** of maintenance items. Each item has an interval in
     km, in months, or both.
   - Logging a service against an item resets its next due point.
   - Status per item: OK, due soon, overdue.
4. **Odometer**: the current reading is the latest km on any entry (service, fuel, expense) or on a
   quick "update km" action. No estimation.
5. **Notifications**: a local Android notification when an item becomes due soon or overdue, by date
   or by km.
6. **Budget tracking and reports**:
   - Log every payment: services, fuel, charging, insurance, registration, tax, parking, tolls,
     cleaning, parts, tires and other.
   - Reports per car: totals per month and year, per category, per component/service type, cost per
     km, and fuel efficiency.
   - Tracking only, no spending limits.
7. **Language**: Arabic and English, with a full right-to-left layout in Arabic. There is one currency,
   set in settings.
8. **Offline**: all data is on the phone, and the app works with no network.

## Non-goals (v1)

- Cloud sync or accounts. They are planned for a later version, so the data model must allow it
  (see Constraints).
- iOS (it comes nearly free with Expo later, but is not tested now).
- Budgets and limits, multiple currencies, currency conversion.
- Looking up manufacturer schedules by make and model.
- Estimating today's km from driving habits.
- Play Store polish: onboarding flow, store listing, privacy policy. Keep it possible, but don't
  build it.

## Anti-goals

- A reminder that never fires. Missed notifications defeat the tracker.
- Losing data on reinstall or a phone change with no way out. v1 has a manual **export/import to a
  JSON file** as the safety net until sync exists.
- Forms that demand every spec field before a car can be saved.

## Constraints

- Android first. It must build an installable APK without Android Studio being central to the
  workflow.
- The owner knows Python and TypeScript.
- The data model is sync-ready:
  - Every row has a UUID primary key and `created_at`/`updated_at` timestamps.
  - Deletes are soft (`deleted_at`).
  - There are no autoincrement IDs that would collide across devices.
- Quantities keep their unit, as in car-care's `UnitSchema`. They are stored as value + unit and
  displayed in the user's preferred unit. Default units are km, L, kPa or psi, and °C.
- Money amounts are stored as **integer minor units** (e.g. cents) to avoid float drift in totals.

## Approaches considered

| Approach | Trade-off |
|----------|-----------|
| **React Native + Expo (TypeScript)**, chosen | The owner knows TS. Expo builds APKs in the cloud (EAS). Mature modules exist for SQLite, local notifications and RTL. Sync is easy to add later, and so is iOS. Cost: the Python domain is ported to TS. |
| Flet (Python) | Reuses pydantic as-is, but mobile support is young, scheduled local notifications are weak, and the app is heavier. That works against a core feature. |
| Flutter (Dart) | Polished UI and strong RTL, but a new language and a full rewrite with no gain the requirements need. |

Kotlin native was dropped: it means a new language and Android-only code, with no gain over Expo.

**Picked: React Native + Expo.** The owner chose it in conversation.

## Decided how

- **Stack**: Expo (managed workflow), TypeScript, Expo Router for navigation.
- **Storage**: `expo-sqlite` on the phone.
- **Notifications**: `expo-notifications`, local scheduled notifications.
- **Domain port**: car-care's enums, schemas, unit convertors, ETRTO tire tables, fuel-efficiency
  and distance functions are ported to TS. `zod` stands in for pydantic. car-care's tests are ported
  too, as the proof the port is faithful.
- **Location**: `C:\Users\aaltt\dev\published\mobile\carify`. car-care stays untouched as reference.

## Design patterns

The owner asked for design patterns to be used, especially a registry for units. Each pattern
below has a concrete job. None is added for its own sake.

- **Registry: units.** This is the centre of the units module.
  - One `UnitRegistry` holds every unit family. Each family has an id, its units, a base unit and a
    conversion strategy.
  - Lookups go through the registry: convert, list a family's units, check that a unit belongs to a
    family, and find the label key for display.
  - A new family is one `register()` call. A duplicate id is rejected.
  - Units are keyed by **family + code**, never by code alone: `"V"` is both a battery-level unit
    and a voltage unit in car-care.
  - This replaces car-care's `UNIT_CONVERTORS` dict.
- **Strategy: conversions.** There are three strategies:
  - *linear*: one factor per unit, so the table is always self-inverse. This is car-care's
    `build_convertors`.
  - *explicit table*: affine scales such as temperature.
  - *interpolated*: battery percentage ↔ resting voltage.
- **Factory**: `linearFamily(...)`, `tableFamily(...)` and `interpolatedFamily(...)` build families
  for the registry.
- **Registry: maintenance presets.** The preset schedule is a registry of item definitions keyed by
  service type. New cars are seeded from it.
- **Repository**: one repository per aggregate (cars, records, maintenance items, settings). Screens
  never write SQL.
- **Adapter**: a small `Db` interface that expo-sqlite satisfies on the phone. A Node SQLite adapter
  satisfies it in tests.
- **Facade**: a `NotificationService` hides expo-notifications behind `reconcile()`. A pure
  planner decides what to notify, so that logic is testable without a phone.

## New domain the reference does not have

car-care has `ServiceRecordSchema.next_due_date/next_due_odometer`, but no schedule. Carify adds:

- **MaintenanceItem** (per car):
  - fields: `service_type` (from `ServiceType`), optional custom name, `interval_km?`,
    `interval_months?`, `soon_km` (default 1,000), `soon_days` (default 30), `enabled`, and the last
    service reference (date + odometer)
  - due rule: due when **either** limit is reached
  - next due km = last km + interval km
  - next due date = last date + interval months
  - status:
    - *overdue* if either limit has passed
    - *due soon* if within `soon_km` or `soon_days`
    - otherwise *OK*
  - no last service yet: count from the purchase odometer and date when known, otherwise from the
    car's first odometer entry and the day the item was created
- **Preset schedule**, copied onto each new car and editable per car (starting numbers, the builder
  may tune them):

  | Item | Interval |
  |------|----------|
  | Oil + oil filter | 10,000 km / 12 mo |
  | Air filter | 20,000 km / 24 mo |
  | Cabin filter | 15,000 km / 12 mo |
  | Fuel filter | 40,000 km |
  | Spark plugs | 40,000 km |
  | Brake pads check | 20,000 km / 12 mo |
  | Brake fluid | 24 mo |
  | Coolant | 60,000 km / 48 mo |
  | Transmission fluid | 60,000 km |
  | Tire rotation | 10,000 km |
  | Alignment | 20,000 km / 12 mo |
  | Battery check | 12 mo |
  | Wiper blades | 12 mo |
  | Inspection | 12 mo |

  Electric cars skip the oil, filter and spark-plug items. The owner may add new items.
- **Document expiry**: insurance and registration expiry dates also produce "due soon" reminders,
  30 days before.
- **Odometer reading**: a table of readings (`car_id`, date, value + unit, source). It is fed by
  every entry with km and by the quick update. "Current km" means the latest reading by date.

## Screens (v1)

1. **Garage**: list of cars with nickname or make+model, current km, and a count of items due soon
   or overdue. Add car.
2. **Car home**: current km with an "update km" button, a due-soon/overdue list, this month's
   spending, and quick-add buttons (service, fuel, expense).
3. **Car profile**: sections matching car-care's schemas, each collapsible and optional.
4. **Maintenance**: the schedule list with status, an edit interval action, and history per item.
5. **Log entry** forms: service (can tick several schedule items it covers, with cost, shop and
   parts), fuel/charging, expense.
6. **Reports**:
   - totals by month and year
   - by category
   - by service type
   - cost per km
   - average fuel efficiency
7. **Settings**: language (Arabic/English), currency, units, notification lead times, export/import
   JSON.

A service with a cost is also counted in reports; it is not entered twice as an expense.

## Notifications

On app open, after any entry is saved, and on a daily background check, the app recomputes the
status of every item. Date-based due points are scheduled as exact local notifications. Km-based ones
can only change when a new reading is entered, so they are checked and notified at save time. Do not
send the same item/status notification twice.

## Left to the builder

- Folder layout, state management, and the UI component library (keep it light).
- Chart library for reports.
- The exact SQLite schema and migrations, within the sync-ready rules above.
- Whether the daily background check uses `expo-background-fetch`/`expo-task-manager` or relies on
  scheduled notifications plus checks on app open. Either is fine if date reminders fire with the
  app closed.
- Visual design.

## Success

The owner can register their cars in Arabic or English, log a service, fuel stop or payment in
under 30 seconds, and get a phone notification before an oil change is due, by km or date. They can
also see what each car has cost by month and by category, all offline, and export the data to a file.
