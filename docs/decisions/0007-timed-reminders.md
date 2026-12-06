# 0007. Timed reminders are a schedule on the maintenance item

- Status: accepted
- Date: 2026-12-06

## Context

Maintenance items were due by an interval (km, months) counted from the last service. The owner
also wants reminders that follow the calendar at a set time, for example "check tire pressure
every Sunday at 10:00", and wants each one to stay due until confirmed.

## Decision

A timed reminder is a maintenance item with two more columns, not a new table or entity type:

- `schedule_json`: `{ unit: 'day' | 'week' | 'month', every, from, time, weekdays? }`. One field,
  so sync merges a schedule whole and never half of one (as with `profile_json`).
- `done_at`: the local time of the last "Done". Only the last one is kept, there is no history.

The item is due (`overdue`) from each of its times until `done_at` or the item's creation is
later than that time. The pure logic is in `src/domain/maintenance/schedule.ts`. An item has
intervals or a schedule; with a schedule the intervals are not used.

Notifications reuse the planner: one notice per coming time, with the time's day in the notice
key. Android gets the next 14 times (within 90 days) as one-shot notifications each time the app
plans. Desktop shows a pending one on start or at the hourly check.

In the sync scan a missing field now equals `null`. Without that, every device would stamp the
new, empty columns of its existing items when it updates, and that stamp would beat a schedule
another device had already set.

## Consequences

- The item list, the due counters, the planner, sync and backup needed small changes only.
- An older app version drops the two fields (ADR 0006) and shows such an item with no schedule.
  It does not read them again after it is updated, so all devices should be updated first.
- Android reminders pause if the app stays closed for more than 14 reminder times. Moving to the
  notification plugin's repeating schedule would remove that limit, but it cannot express
  "every N weeks" or the month-end rule.
- `done_at` is local time, so two devices in different time zones can disagree by the offset.
