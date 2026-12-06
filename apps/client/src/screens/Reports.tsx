import { useState } from "react";
import { toKm } from "../data/repositories/records";
import { averageFuelEfficiency } from "../domain/records";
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

export function Reports({ carId }: { carId: string }) {
  const { t, language } = useT();

  const { prefs } = useApp();

  const [year, setYear] = useState(new Date().getFullYear());

  const records = useLoad((app) => app.records.list(carId), [carId]);

  if (records === undefined) {
    return null;
  }

  const from = `${year}-01-01`;

  const to = `${year}-12-31`;

  const spends = toSpends(records);

  const inYear = spends.filter((s) => s.date >= from && s.date <= to);

  const total = inYear.reduce((sum, s) => sum + s.amount_minor, 0);

  const years = [...new Set([year, new Date().getFullYear(), ...Object.keys(totalsByYear(spends)).map(Number)])].sort();

  const readings = records.flatMap((r) =>
    "odometer" in r.data && r.data.odometer
      ? [{ date: r.date, km: toKm({ date: r.date, odometer_value: r.data.odometer.value, odometer_unit: r.data.odometer.unit }) }]
      : [],
  );

  const perKm = costPerKm(inYear, distanceDriven(readings, from, to));

  const fuel = records.filter((r) => r.kind === "fuel" && r.date >= from && r.date <= to).map((r) => r.data as FuelLog);

  const efficiency = averageFuelEfficiency(fuel, prefs.fuel_efficiency);

  const show = (minor: number) => money(minor, prefs.currency, language);

  const bars = (totals: Partial<Record<string, number>>, group: string) =>
    Object.entries(totals)
      .filter(([, v]) => (v ?? 0) > 0)
      .sort(([, a], [, b]) => (b ?? 0) - (a ?? 0))
      .map(([key, value]) => ({ key, label: t(`${group}.${key}`), value: value ?? 0, display: show(value ?? 0) }));

  const monthName = (m: number) => new Intl.DateTimeFormat(language, { month: "short" }).format(new Date(year, m, 1));

  return (
    <div className="p-4 pb-12">
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("reports.year")}>
        {years.map((y) => (
          <button
            key={y}
            aria-pressed={y === year}
            className="num min-h-11 cursor-pointer rounded-full border border-line bg-surface px-4 transition-colors hover:bg-sunken aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink"
            onClick={() => setYear(y)}
          >
            {String(y)}
          </button>
        ))}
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

      {total === 0 ? (
        <p className="py-8 text-center text-muted">{t("reports.no_data")}</p>
      ) : (
        [
          {
            title: "reports.by_month",
            list: totalsByMonth(inYear, year)
              .map((value, m) => ({ key: String(m), label: monthName(m), value, display: show(value) }))
              .filter((b) => b.value > 0),
          },
          { title: "reports.by_category", list: bars(totalsByCategory(inYear), "expense_category") },
          { title: "reports.by_service", list: bars(totalsByServiceType(inYear), "service_type") },
        ]
          .filter((group) => group.list.length > 0)
          .map((group) => (
            <section key={group.title} className={card}>
              <h2 className="mb-3 font-semibold">{t(group.title)}</h2>

              <BarList bars={group.list} />
            </section>
          ))
      )}
    </div>
  );
}
