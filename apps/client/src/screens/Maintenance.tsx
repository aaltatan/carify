import { useState } from "react";
import { fuelOf } from "../data/repositories/cars";
import type { DueItem } from "../data/repositories/maintenance";
import { today } from "../domain/dates";
import { SERVICE_TYPES, type ServiceType } from "../domain/enums";
import { parseLocaleNumber } from "../domain/numbers";
import { labelKey, units } from "../domain/units";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { NumberField, SelectField, TextField } from "../ui/fields";
import { formatDate, formatDistance, money } from "../ui/format";

type IntervalText = { distance: string; months: string; soonDistance: string; soonDays: string };

const card = "mt-4 rounded-lg border border-black/10 p-4";

const primary = "mt-2 rounded-md bg-blue-600 px-4 py-2 text-white";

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
    <>
      <NumberField label={`${t("maintenance.interval_distance")} (${unit})`} value={value.distance} onChange={set("distance")} />

      <NumberField label={t("maintenance.interval_months")} value={value.months} onChange={set("months")} />

      <NumberField label={`${t("maintenance.soon_distance")} (${unit})`} value={value.soonDistance} onChange={set("soonDistance")} />

      <NumberField label={t("maintenance.soon_days")} value={value.soonDays} onChange={set("soonDays")} />
    </>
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

function ItemEditor({ item }: { item: DueItem }) {
  const { t, language } = useT();

  const { maintenance, prefs, afterWrite } = useApp();

  const distance = useDistance();

  const [text, setText] = useState<IntervalText>({
    distance: distance.show(item.interval_km),
    months: item.interval_months === null ? "" : String(item.interval_months),
    soonDistance: distance.show(item.soon_km),
    soonDays: String(item.soon_days),
  });

  const [enabled, setEnabled] = useState(item.enabled);

  const [error, setError] = useState<string>();

  const history = useLoad((app) => app.maintenance.historyFor(item.id), [item.id]);

  const save = async () => {
    const patch = parseIntervals(text, distance.store);

    if (patch === null) {
      setError(t("common.invalid"));

      return;
    }

    try {
      await maintenance.update(item.id, { ...patch, enabled });

      setError(undefined);

      await afterWrite();
    } catch {
      setError(t("maintenance.interval_required"));
    }
  };

  return (
    <div className="pb-4">
      <IntervalFields value={text} onChange={setText} />

      <label className="mb-3 flex items-center gap-2">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />

        <span>{t("maintenance.enabled")}</span>
      </label>

      {error !== undefined && <p className="text-sm text-red-600">{error}</p>}

      <button type="button" className={primary} onClick={save}>
        {t("common.save")}
      </button>

      <h3 className="mt-4 text-sm font-medium">{t("maintenance.history")}</h3>

      {history?.length === 0 && <p>{t("maintenance.no_history")}</p>}

      {history?.map((h) => (
        <div key={h.id} className="py-1">
          <div>{formatDate(h.date, language)}</div>

          <div className="text-sm opacity-70">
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

  const [text, setText] = useState<IntervalText>({
    distance: "",
    months: "",
    soonDistance: distance.show(prefs.soon_km),
    soonDays: String(prefs.soon_days),
  });

  const [error, setError] = useState<string>();

  const add = async () => {
    const patch = parseIntervals(text, distance.store);

    if (patch === null) {
      setError(t("common.invalid"));

      return;
    }

    try {
      await maintenance.add(carId, { service_type: type, name: name.trim() || undefined, ...patch });

      setName("");

      setText({ ...text, distance: "", months: "" });

      setError(undefined);

      await afterWrite();
    } catch {
      setError(t("maintenance.interval_required"));
    }
  };

  return (
    <section className={card}>
      <h2 className="mb-2 font-medium">{t("maintenance.add_item")}</h2>

      <SelectField
        label={t("log.service_type")}
        value={type}
        options={SERVICE_TYPES.map((v) => ({ value: v, label: t(`service_type.${v}`) }))}
        onChange={setType}
      />

      <TextField label={t("maintenance.name")} value={name} onChange={setName} />

      <IntervalFields value={text} onChange={setText} />

      {error !== undefined && <p className="text-sm text-red-600">{error}</p>}

      <button type="button" className={primary} onClick={add}>
        {t("common.add")}
      </button>
    </section>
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
      <p className="text-sm opacity-70">{t("maintenance.add_presets_hint")}</p>

      {message !== undefined && <p className="mt-2 text-sm">{message}</p>}

      <button type="button" className={primary} onClick={add}>
        {t("maintenance.add_presets")}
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
    [
      item.interval_km === null ? null : formatDistance(item.interval_km, prefs.length, language, t),
      item.interval_months === null ? null : `${item.interval_months} ${t("maintenance.months")}`,
    ]
      .filter(Boolean)
      .join(" / ");

  return (
    <div className="p-4 pb-12">
      {items.map((item) => (
        <div key={item.id} className="border-b border-black/10">
          <button
            className="flex w-full items-center justify-between py-2 text-start"
            aria-expanded={open === item.id}
            onClick={() => setOpen(open === item.id ? null : item.id)}
          >
            <span>
              <span className="block">{item.name || t(`service_type.${item.service_type}`)}</span>

              <span className="block text-sm opacity-70">{every(item)}</span>
            </span>

            {item.enabled && (
              <span
                className={`rounded-full px-3 py-1 text-sm ${item.status === "overdue" ? "bg-red-100" : item.status === "soon" ? "bg-yellow-100" : "bg-black/5"}`}
              >
                {t(`status.${item.status}`)}
              </span>
            )}
          </button>

          {open === item.id && <ItemEditor item={item} />}
        </div>
      ))}

      <AddPresets carId={carId} />

      <AddItem carId={carId} />
    </div>
  );
}
