import { useState } from "react";
import { carName } from "../data/repositories/cars";
import { toKm } from "../data/repositories/records";
import { averageFuelEfficiency, efficiencyByMonth, fuelPriceByMonth } from "../domain/records";
import {
  costPerKm,
  distanceDriven,
  toSpends,
  totalsByCategory,
  totalsByMonth,
  totalsByServiceType,
  totalsByYear,
} from "../domain/reports";
import type { FuelLog } from "../domain/schemas";
import { labelKey, units } from "../domain/units";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { BarList } from "../ui/BarList";
import { formatQuantity, money } from "../ui/format";

const card = "card mb-4 p-4";

const stat = "text-sm text-muted";

const chip =
  "num min-h-11 cursor-pointer rounded-full border border-line bg-surface px-4 transition-colors hover:bg-sunken aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink";

type Bar = { key: string; label: string; value: number; display: string };

/** One car's reports, or every (not archived) car's together when `carId` is absent. */
export function Reports({ carId }: { carId?: string }) {
  const { t, language } = useT();

  const { prefs } = useApp();

  const [year, setYear] = useState<number | "all">(new Date().getFullYear());

  const garage = useLoad(
    async (app) => {
      const cars = carId === undefined ? await app.cars.list() : [await app.cars.get(carId)];

      return Promise.all(
        cars.flatMap((car) => (car === null ? [] : [car])).map(async (car) => ({ car, records: await app.records.list(car.id) })),
      );
    },
    [carId],
  );

  if (garage === undefined) {
    return null;
  }

  const from = year === "all" ? undefined : `${year}-01-01`;

  const to = year === "all" ? undefined : `${year}-12-31`;

  const inPeriod = (date: string) => (from === undefined || date >= from) && (to === undefined || date <= to);

  const perCar = garage.map(({ car, records }) => {
    const readings = records.flatMap((r) =>
      "odometer" in r.data && r.data.odometer
        ? [{ date: r.date, km: toKm({ date: r.date, odometer_value: r.data.odometer.value, odometer_unit: r.data.odometer.unit }) }]
        : [],
    );

    return {
      car,
      all: toSpends(records),
      spends: toSpends(records).filter((s) => inPeriod(s.date)),
      distance: distanceDriven(readings, from, to),
      fuel: records.filter((r) => r.kind === "fuel").map((r) => r.data as FuelLog),
    };
  });

  const spends = perCar.flatMap((c) => c.spends);

  const names = new Map(perCar.map((c) => [c.car.id, carName(c.car.profile)]));

  const total = spends.reduce((sum, s) => sum + s.amount_minor, 0);

  const thisYear = new Date().getFullYear();

  const years = [
    ...new Set([...(year === "all" ? [] : [year]), thisYear, ...Object.keys(totalsByYear(perCar.flatMap((c) => c.all))).map(Number)]),
  ].sort();

  const perKm = costPerKm(spends, perCar.reduce((sum, c) => sum + c.distance, 0));

  // Efficiency mixes cars badly, so it is shown for one car only.
  const single = carId === undefined ? null : perCar[0];

  const fuel = single?.fuel ?? [];

  const efficiency = single ? averageFuelEfficiency(fuel.filter((f) => inPeriod(f.date)), prefs.fuel_efficiency) : null;

  const show = (minor: number) => money(minor, prefs.currency, language);

  const bars = (totals: Partial<Record<string, number>>, label: (key: string) => string, display = show): Bar[] =>
    Object.entries(totals)
      .filter(([, v]) => (v ?? 0) > 0)
      .sort(([, a], [, b]) => (b ?? 0) - (a ?? 0))
      .map(([key, value]) => ({ key, label: label(key), value: value ?? 0, display: display(value ?? 0) }));

  const monthName = (m: number) =>
    new Intl.DateTimeFormat(language, { month: "short" }).format(new Date(year === "all" ? thisYear : year, m, 1));

  const byMonth = (values: (number | null)[], display: (v: number) => string): Bar[] =>
    values.flatMap((value, m) => (value === null || value <= 0 ? [] : [{ key: String(m), label: monthName(m), value, display: display(value) }]));

  // Minor units per litre, shown per the user's volume unit.
  const litresPerUnit = units.convert(1, "volume", prefs.volume, "l");

  const groups: { title: string; list: Bar[] }[] =
    total === 0
      ? []
      : [
          year === "all"
            ? { title: "reports.by_year", list: bars(totalsByYear(spends), (y) => y).sort((a, b) => a.key.localeCompare(b.key)) }
            : { title: "reports.by_month", list: byMonth(totalsByMonth(spends, year), show) },
          ...(carId === undefined
            ? [
                {
                  title: "reports.by_car",
                  list: bars(
                    Object.fromEntries(perCar.map((c) => [c.car.id, c.spends.reduce((sum, s) => sum + s.amount_minor, 0)])),
                    (id) => names.get(id) ?? id,
                  ),
                },
              ]
            : []),
          { title: "reports.by_category", list: bars(totalsByCategory(spends), (k) => t(`expense_category.${k}`)) },
          { title: "reports.by_service", list: bars(totalsByServiceType(spends), (k) => t(`service_type.${k}`)) },
        ];

  // Fuel trends need months, so they are for one car in one year.
  if (single && year !== "all") {
    groups.push(
      {
        title: "reports.fuel_price",
        list: byMonth(fuelPriceByMonth(fuel, year), (perLitre) =>
          t("reports.per_unit", { price: show(Math.round(perLitre * litresPerUnit)), unit: t(labelKey("volume", prefs.volume)) }),
        ),
      },
      {
        title: "reports.efficiency_by_month",
        list: byMonth(
          efficiencyByMonth(fuel, year, prefs.fuel_efficiency).map((q) => q?.value ?? null),
          (value) => formatQuantity({ value, unit: prefs.fuel_efficiency }, "fuel_efficiency", language, t),
        ),
      },
    );
  }

  return (
    <div className="p-4 pb-12">
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("reports.year")}>
        {years.map((y) => (
          <button key={y} aria-pressed={y === year} className={chip} onClick={() => setYear(y)}>
            {String(y)}
          </button>
        ))}

        <button aria-pressed={year === "all"} className={chip} onClick={() => setYear("all")}>
          {t("reports.all_time")}
        </button>
      </div>

      <section className={`${card} grid gap-4 sm:grid-cols-3`}>
        <div>
          <div className={stat}>{t("reports.total")}</div>

          <div className="num text-3xl font-semibold tracking-tight">{show(total)}</div>
        </div>

        {perKm !== null && (
          <div>
            <div className={stat}>{t("reports.cost_per_km", { unit: t(labelKey("length", prefs.length)) })}</div>

            <div className="num text-xl font-medium">{show(Math.round(perKm * units.convert(1, "length", prefs.length, "km")))}</div>
          </div>
        )}

        {efficiency !== null && (
          <div>
            <div className={stat}>{t("reports.avg_efficiency")}</div>

            <div className="num text-xl font-medium">{formatQuantity(efficiency, "fuel_efficiency", language, t)}</div>
          </div>
        )}
      </section>

      {total === 0 && <p className="py-8 text-center text-muted">{t("reports.no_data")}</p>}

      {groups
        .filter((group) => group.list.length > 0)
        .map((group) => (
          <section key={group.title} className={card}>
            <h2 className="mb-3 font-semibold">{t(group.title)}</h2>

            <BarList bars={group.list} />
          </section>
        ))}
    </div>
  );
}
