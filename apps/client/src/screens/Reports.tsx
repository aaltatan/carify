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

const card = "mb-3 rounded-lg border border-black/10 p-4";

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
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={t("reports.year")}>
        {years.map((y) => (
          <button
            key={y}
            aria-pressed={y === year}
            className="rounded-full border border-black/20 px-3 py-1 aria-pressed:bg-blue-600 aria-pressed:text-white"
            onClick={() => setYear(y)}
          >
            {String(y)}
          </button>
        ))}
      </div>

      <section className={card}>
        <div className="text-sm font-medium">{t("reports.total")}</div>

        <div className="text-2xl">{show(total)}</div>

        {perKm !== null && (
          <>
            <div className="mt-3 text-sm font-medium">{t("reports.cost_per_km", { unit: t(labelKey("length", prefs.length)) })}</div>

            <div className="text-xl">{show(Math.round(perKm * units.convert(1, "length", prefs.length, "km")))}</div>
          </>
        )}

        {efficiency !== null && (
          <>
            <div className="mt-3 text-sm font-medium">{t("reports.avg_efficiency")}</div>

            <div className="text-xl">{formatQuantity(efficiency, "fuel_efficiency", language, t)}</div>
          </>
        )}
      </section>

      {total === 0 ? (
        <p>{t("reports.no_data")}</p>
      ) : (
        <>
          <section className={card}>
            <h2 className="mb-2 font-medium">{t("reports.by_month")}</h2>

            <BarList
              bars={totalsByMonth(inYear, year)
                .map((value, m) => ({ key: String(m), label: monthName(m), value, display: show(value) }))
                .filter((b) => b.value > 0)}
            />
          </section>

          <section className={card}>
            <h2 className="mb-2 font-medium">{t("reports.by_category")}</h2>

            <BarList bars={bars(totalsByCategory(inYear), "expense_category")} />
          </section>

          <section className={card}>
            <h2 className="mb-2 font-medium">{t("reports.by_service")}</h2>

            <BarList bars={bars(totalsByServiceType(inYear), "service_type")} />
          </section>
        </>
      )}
    </div>
  );
}
