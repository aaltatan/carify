import { useState } from "react";
import { atPurchase, useNav } from "../app/nav";
import { fuelOf } from "../data/repositories/cars";
import type { DueItem } from "../data/repositories/maintenance";
import { today, weekdayOf } from "../domain/dates";
import { SERVICE_TYPES, type ServiceType } from "../domain/enums";
import { SCHEDULE_UNITS, type Schedule, type ScheduleUnit, scheduleSchema } from "../domain/maintenance/schedule";
import { parseLocaleNumber } from "../domain/numbers";
import { labelKey, units } from "../domain/units";
import { type Translate, useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { CheckField, DateField, Disclosure, NumberField, SelectField, TextField, TimeField } from "../ui/fields";
import { formatDate, formatDistance, money } from "../ui/format";
import { Icon } from "../ui/Icon";

type IntervalText = { distance: string; months: string; soonDistance: string; soonDays: string };

const card = "card mt-4 p-4";

const primary = "btn btn-primary";

const CHIP = { overdue: "bg-danger-soft text-danger", soon: "bg-warn-soft text-warn", unknown: "bg-sunken text-muted" } as const;

/** Distances are stored in km and edited in the user's length unit. */
function useDistance() {
  const { prefs } = useApp();

  return {
    show: (km: number | null) => (km === null ? "" : String(Math.round(units.convert(km, "length", "km", prefs.length)))),
    store: (value: number | null) =>
      value === null ? null : Math.round(units.convert(value, "length", prefs.length, "km")),
  };
}

function IntervalFields({ value, onChange }: { value: IntervalText; onChange: (v: IntervalText) => void }) {
  const { t } = useT();

  const { prefs } = useApp();

  const unit = t(labelKey("length", prefs.length));

  const set = (key: keyof IntervalText) => (text: string) => onChange({ ...value, [key]: text });

  return (
    <div className="grid grid-cols-2 items-end gap-x-3">
      <NumberField label={`${t("maintenance.interval_distance")} (${unit})`} value={value.distance} onChange={set("distance")} />

      <NumberField label={t("maintenance.interval_months")} value={value.months} onChange={set("months")} />

      <NumberField label={`${t("maintenance.soon_distance")} (${unit})`} value={value.soonDistance} onChange={set("soonDistance")} />

      <NumberField label={t("maintenance.soon_days")} value={value.soonDays} onChange={set("soonDays")} />
    </div>
  );
}

function parseIntervals(text: IntervalText, store: (v: number | null) => number | null) {
  const n = (s: string) => (s.trim() === "" ? null : parseLocaleNumber(s));

  const values = [n(text.distance), n(text.months), n(text.soonDistance), n(text.soonDays)];

  if (values.some((v, i) => v === null && Object.values(text)[i].trim() !== "")) {
    return null;
  }

  // 0 (or 0.3 months, which rounds to 0) is a typo, not a missing interval: say "not valid".
  if (values.some((v) => v !== null && Math.round(v) < 1)) {
    return null;
  }

  const [distance, months, soonDistance, soonDays] = values;

  return {
    interval_km: store(distance),
    interval_months: months === null ? null : Math.round(months),
    ...(soonDistance !== null && { soon_km: store(soonDistance) ?? 0 }),
    ...(soonDays !== null && { soon_days: Math.round(soonDays) }),
  };
}

type ScheduleText = { every: string; unit: ScheduleUnit; time: string; from: string; weekdays: number[] };

/** An item is timed either by intervals since its last service, or by a reminder at set times. */
type Timing = { mode: "interval" | "timed"; interval: IntervalText; timed: ScheduleText };

const scheduleText = (schedule: Schedule | null): ScheduleText => ({
  every: String(schedule?.every ?? 1),
  unit: schedule?.unit ?? "week",
  time: schedule?.time ?? "10:00",
  from: schedule?.from ?? today(),
  weekdays: schedule?.weekdays ?? [weekdayOf(today())],
});

// 2023-01-01 was a Sunday, so day 1 + n is weekday n.
const weekdayName = (weekday: number, language: string) =>
  new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + weekday)));

function ScheduleFields({ value, onChange }: { value: ScheduleText; onChange: (v: ScheduleText) => void }) {
  const { t, language } = useT();

  const toggle = (day: number) =>
    onChange({
      ...value,
      weekdays: value.weekdays.includes(day) ? value.weekdays.filter((d) => d !== day) : [...value.weekdays, day].sort(),
    });

  return (
    <>
      <div className="grid grid-cols-2 items-end gap-x-3">
        <NumberField label={t("maintenance.every")} value={value.every} onChange={(every) => onChange({ ...value, every })} />

        <SelectField
          label={t("maintenance.period")}
          value={value.unit}
          options={SCHEDULE_UNITS.map((unit) => ({ value: unit, label: t(`maintenance.unit_${unit}`) }))}
          onChange={(unit) => onChange({ ...value, unit })}
        />

        <TimeField label={t("maintenance.time")} value={value.time} onChange={(time) => onChange({ ...value, time })} />

        <DateField label={t("maintenance.starts")} value={value.from} onChange={(from) => onChange({ ...value, from })} />
      </div>

      {value.unit === "week" && (
        <fieldset className="mb-4">
          <legend className="mb-1.5 block text-sm font-medium">{t("maintenance.weekdays")}</legend>

          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <button
                key={day}
                type="button"
                className={`btn ${value.weekdays.includes(day) ? "btn-primary" : "btn-secondary"}`}
                aria-pressed={value.weekdays.includes(day)}
                onClick={() => toggle(day)}
              >
                {weekdayName(day, language)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}

function TimingFields({ value, onChange }: { value: Timing; onChange: (v: Timing) => void }) {
  const { t } = useT();

  return (
    <>
      <SelectField
        label={t("maintenance.timing")}
        value={value.mode}
        options={[
          { value: "interval", label: t("maintenance.timing_interval") },
          { value: "timed", label: t("maintenance.timing_timed") },
        ]}
        onChange={(mode) => onChange({ ...value, mode })}
      />

      {value.mode === "interval" ? (
        <IntervalFields value={value.interval} onChange={(interval) => onChange({ ...value, interval })} />
      ) : (
        <ScheduleFields value={value.timed} onChange={(timed) => onChange({ ...value, timed })} />
      )}
    </>
  );
}

/** The fields to save for either mode (the other mode's are cleared), or null when something typed is not valid. */
function parseTiming(timing: Timing, store: (v: number | null) => number | null) {
  if (timing.mode === "interval") {
    const patch = parseIntervals(timing.interval, store);

    return patch === null ? null : { ...patch, schedule: null };
  }

  const { every, unit, time, from, weekdays } = timing.timed;

  const schedule = scheduleSchema.safeParse({
    unit,
    every: parseLocaleNumber(every),
    from,
    time,
    ...(unit === "week" && { weekdays }),
  });

  return schedule.success ? { interval_km: null, interval_months: null, schedule: schedule.data } : null;
}

/** "Every 2 weeks · Sun, Wed · 10:00". */
function describeSchedule(schedule: Schedule, language: string, t: Translate): string {
  const names = (schedule.weekdays ?? []).map((d) => weekdayName(d, language));

  const days = schedule.unit === "week" ? new Intl.ListFormat(language, { style: "narrow" }).format(names) : null;

  return [t(`maintenance.every_${schedule.unit}`, { count: schedule.every }), days, schedule.time].filter(Boolean).join(" · ");
}

function ItemEditor({ item }: { item: DueItem }) {
  const { t, language } = useT();

  const { maintenance, prefs, afterWrite } = useApp();

  const distance = useDistance();

  const [timing, setTiming] = useState<Timing>({
    mode: item.schedule === null ? "interval" : "timed",
    interval: {
      distance: distance.show(item.interval_km),
      months: item.interval_months === null ? "" : String(item.interval_months),
      soonDistance: distance.show(item.soon_km),
      soonDays: String(item.soon_days),
    },
    timed: scheduleText(item.schedule),
  });

  const [enabled, setEnabled] = useState(item.enabled);

  const [error, setError] = useState<string>();

  // "Saved" stays until the next edit, so the user knows the changes went through.
  const [saved, setSaved] = useState(false);

  const history = useLoad((app) => app.maintenance.historyFor(item.id), [item.id]);

  const done = async () => {
    await maintenance.markDone(item.id);

    await afterWrite();
  };

  const save = async () => {
    const patch = parseTiming(timing, distance.store);

    if (patch === null) {
      setError(t("common.invalid"));

      return;
    }

    try {
      await maintenance.update(item.id, { ...patch, enabled });

      setError(undefined);

      setSaved(true);

      await afterWrite();
    } catch {
      setError(t("maintenance.interval_required"));
    }
  };

  return (
    <div className="pb-4 pt-1">
      {item.schedule !== null && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          {item.enabled && item.status === "overdue" && (
            <button type="button" className={primary} onClick={done}>
              <Icon name="check" />

              {t("maintenance.done")}
            </button>
          )}

          {item.done_at !== null && (
            <span className="num text-sm text-muted">
              {t("maintenance.last_done", {
                when: new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.done_at)),
              })}
            </span>
          )}
        </div>
      )}

      <TimingFields
        value={timing}
        onChange={(v) => {
          setTiming(v);

          setSaved(false);
        }}
      />

      <CheckField
        label={t("maintenance.enabled")}
        checked={enabled}
        onChange={(on) => {
          setEnabled(on);

          setSaved(false);
        }}
      />

      {error !== undefined && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="mt-3 flex items-center gap-3">
        <button type="button" className={primary} onClick={save}>
          {t("common.save")}
        </button>

        {saved && (
          <span role="status" className="flex items-center gap-1.5 text-sm text-ok">
            <Icon name="check" className="size-4" />

            {t("common.saved")}
          </span>
        )}
      </div>

      {/* A timed reminder is confirmed with Done, not by logging a service, so it has no service history. */}
      {item.schedule === null && <h3 className="mt-5 text-sm font-medium text-muted">{t("maintenance.history")}</h3>}

      {item.schedule === null && history?.length === 0 && <p className="py-1 text-muted">{t("maintenance.no_history")}</p>}

      {history?.map((h) => (
        <div key={h.id} className="py-1">
          <div>{formatDate(h.date, language)}</div>

          <div className="num text-sm text-muted">
            {[
              h.km === null ? null : formatDistance(h.km, prefs.length, language, t),
              h.cost_minor === null ? null : money(h.cost_minor, prefs.currency, language),
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      ))}
    </div>
  );
}

function AddItem({ carId }: { carId: string }) {
  const { t } = useT();

  const { maintenance, prefs, afterWrite } = useApp();

  const distance = useDistance();

  const [type, setType] = useState<ServiceType>("other");

  const [name, setName] = useState("");

  const [timing, setTiming] = useState<Timing>({
    mode: "interval",
    interval: { distance: "", months: "", soonDistance: distance.show(prefs.soon_km), soonDays: String(prefs.soon_days) },
    timed: scheduleText(null),
  });

  const [error, setError] = useState<string>();

  const add = async () => {
    const patch = parseTiming(timing, distance.store);

    if (patch === null) {
      setError(t("common.invalid"));

      return;
    }

    try {
      await maintenance.add(carId, { service_type: type, name: name.trim() || undefined, ...patch });

      setName("");

      setTiming({ ...timing, interval: { ...timing.interval, distance: "", months: "" } });

      setError(undefined);

      await afterWrite();
    } catch {
      setError(t("maintenance.interval_required"));
    }
  };

  return (
    <Disclosure title={t("maintenance.add_item")}>
      <SelectField
        label={t("log.service_type")}
        value={type}
        options={SERVICE_TYPES.map((v) => ({ value: v, label: t(`service_type.${v}`) }))}
        onChange={setType}
      />

      <TextField label={t("maintenance.name")} value={name} onChange={setName} />

      <TimingFields value={timing} onChange={setTiming} />

      {error !== undefined && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {error}
        </p>
      )}

      <button type="button" className={`${primary} mb-3`} onClick={add}>
        {t("common.add")}
      </button>
    </Disclosure>
  );
}

/** Brings a car up to the current preset schedule, e.g. one made before new presets were added. */
function AddPresets({ carId }: { carId: string }) {
  const { t } = useT();

  const { cars, maintenance, prefs, afterWrite } = useApp();

  const [message, setMessage] = useState<string>();

  const add = async () => {
    const car = await cars.get(carId);

    if (car === null) {
      return;
    }

    const added = await maintenance.seed(carId, fuelOf(car.profile), prefs.soon_km, prefs.soon_days);

    setMessage(added === 0 ? t("maintenance.presets_none") : t("maintenance.presets_added", { count: added }));

    await afterWrite();
  };

  return (
    <section className={card}>
      <p className="text-sm text-muted">{t("maintenance.add_presets_hint")}</p>

      {message !== undefined && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}

      <button type="button" className="btn btn-secondary mt-3" onClick={add}>
        {t("maintenance.add_presets")}
      </button>
    </section>
  );
}

/** Shown while a used car has items with unknown history: explains them and opens the purchase service form. */
function UnknownHistory({ carId }: { carId: string }) {
  const { t } = useT();

  const push = useNav((s) => s.push);

  const { cars } = useApp();

  const open = async () => {
    const purchase = (await cars.get(carId))?.profile.purchase_info;

    push({ name: "log", carId, kind: "service", atPurchase: purchase && atPurchase(purchase) });
  };

  return (
    <section className="card mb-4 p-4">
      <p className="text-sm text-muted">{t("maintenance.unknown_hint")}</p>

      <button type="button" className="btn btn-secondary mt-3" onClick={open}>
        {t("maintenance.purchase_service")}
      </button>
    </section>
  );
}

export function Maintenance({ carId }: { carId: string }) {
  const { t, language } = useT();

  const { prefs } = useApp();

  const [open, setOpen] = useState<string | null>(null);

  // Disabled items are listed too, so they can be turned back on.
  const items = useLoad(
    async (app) => {
      const due = await app.maintenance.dueList(carId, today());

      const all = await app.maintenance.list(carId);

      const off = all
        .filter((item) => !item.enabled)
        .map((item) => ({ ...item, status: "ok" as const, dueKm: null, dueDate: null }));

      return [...due, ...off];
    },
    [carId],
  );

  if (items === undefined) {
    return null;
  }

  const every = (item: DueItem) =>
    item.schedule !== null
      ? describeSchedule(item.schedule, language, t)
      : [
          item.interval_km === null ? null : formatDistance(item.interval_km, prefs.length, language, t),
          item.interval_months === null ? null : `${item.interval_months} ${t("maintenance.months")}`,
        ]
          .filter(Boolean)
          .join(" / ");

  const next = (item: DueItem) =>
    [
      item.dueKm === null ? null : t("maintenance.due_at_km", { km: formatDistance(item.dueKm, prefs.length, language, t) }),
      item.dueDate === null ? null : t("maintenance.due_on", { date: formatDate(item.dueDate, language) }),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="p-4 pb-12">
      {items.some((item) => item.status === "unknown") && <UnknownHistory carId={carId} />}

      <ul className="card divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="px-4">
            <button
              className="flex w-full cursor-pointer items-center gap-3 py-3 text-start"
              aria-expanded={open === item.id}
              onClick={() => setOpen(open === item.id ? null : item.id)}
            >
              <span className="min-w-0 flex-1">
                <span className={`block ${item.enabled ? "" : "text-muted"}`}>{item.name || t(`service_type.${item.service_type}`)}</span>

                <span className="num block text-sm text-muted">
                  {item.enabled ? every(item) : t("maintenance.off")}
                </span>

                {item.enabled && next(item) !== "" && <span className="num block text-sm text-muted">{next(item)}</span>}
              </span>

              {item.enabled && item.status !== "ok" && (
                <span className={`chip ${CHIP[item.status]}`}>{t(item.schedule !== null ? "status.due" : `status.${item.status}`)}</span>
              )}

              <Icon name="down" className={`size-5 text-muted transition-transform ${open === item.id ? "rotate-180" : ""}`} />
            </button>

            {open === item.id && <ItemEditor item={item} />}
          </li>
        ))}
      </ul>

      <AddPresets carId={carId} />

      <AddItem carId={carId} />
    </div>
  );
}
