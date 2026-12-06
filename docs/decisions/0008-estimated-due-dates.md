# 0008. Estimated dates for km due points

- Status: accepted
- Date: 2026-12-06

## Context

An item due by km shows "Due at 85,000 km", and the owner has to work out when that will be.
Android schedules notifications ahead of time, but only for a date, so an item due by km alone
was never announced while the app was closed: it only showed once the app was opened after a
new reading.

## Decision

- The driving rate is km per day between the first and last odometer reading of the last 90
  days, when those are at least 14 days apart; otherwise the same over all readings; otherwise
  unknown. A rate of zero or less (a lower reading, a typo) counts as unknown.
  (`kmPerDay` in `src/domain/maintenance/due.ts`.)
- An item with a km due point still ahead gets an `estimatedDate`: today plus the km left divided
  by the rate. It is computed each time, never stored or synced.
- The screens show "About {date}" next to the due points when the estimate comes before the due
  date (or the item has none).
- The planner schedules the "due soon" notice at the earlier of `dueDate - soon_days` and
  `estimatedDate - soon_days`. An estimate never schedules "overdue": that stays a fact from the
  odometer or the calendar. The notice key does not include the estimate, so a moving estimate
  replaces its own scheduled notice and a delivered one is not sent again.

## Consequences

- km-only items now announce themselves on Android with the app closed, as long as the owner
  enters a reading now and then.
- The estimate is only as good as the readings: a long trip or a long stay at home moves it.
- No migration, no sync change.
