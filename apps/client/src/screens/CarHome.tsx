import { carName } from "../data/repositories/cars";
import { today } from "../domain/dates";
import type { RecordKind } from "../data/repositories/records";
import { toSpends, totalsByMonth } from "../domain/reports";
import { useT } from "../i18n";
import { useNav } from "../app/nav";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDate, formatDistance, money } from "../ui/format";

const DUE_SHOWN = 5;

const ADD: { kind: RecordKind; label: string }[] = [
  { kind: "service", label: "home.add_service" },
  { kind: "fuel", label: "home.add_fuel" },
  { kind: "charging", label: "home.add_charging" },
  { kind: "expense", label: "home.add_expense" },
];

const card = "mb-3 rounded-lg border border-black/10 p-4";

const link = "px-2 py-1 text-blue-600";

export function CarHome({ carId }: { carId: string }) {
  const { t, language } = useT();

  const push = useNav((s) => s.push);

  const { prefs } = useApp();

  const data = useLoad(
    async (app) => {
      const now = today();

      return {
        car: await app.cars.get(carId),
        km: await app.records.currentKm(carId),
        due: (await app.maintenance.dueList(carId, now)).filter((item) => item.status !== "ok"),
        month: totalsByMonth(toSpends(await app.records.list(carId)), Number(now.slice(0, 4)))[Number(now.slice(5, 7)) - 1],
      };
    },
    [carId],
  );

  if (!data?.car) {
    return null;
  }

  const go = (name: "maintenance" | "reports" | "history" | "profile") => push({ name, carId });

  return (
    <div className="p-4 pb-12">
      <h1 className="mb-3 text-xl font-bold">{carName(data.car.profile)}</h1>

      <section className={`${card} flex items-center gap-3`}>
        <div className="flex-1">
          <div className="text-sm font-medium">{t("home.current_km")}</div>

          <div className="text-2xl">
            {data.km === null ? t("home.no_km") : formatDistance(data.km, prefs.length, language, t)}
          </div>
        </div>

        <button className="rounded bg-black/5 px-3 py-2" onClick={() => push({ name: "log", carId, kind: "reading" })}>
          {t("home.update_km")}
        </button>
      </section>

      <section className={card}>
        <h2 className="mb-2 font-medium">{t("home.due_title")}</h2>

        {data.due.length === 0 ? (
          <p>{t("home.nothing_due")}</p>
        ) : (
          data.due.slice(0, DUE_SHOWN).map((item) => (
            <button key={item.id} className="flex w-full items-center justify-between py-2 text-start" onClick={() => go("maintenance")}>
              <span>
                <span className="block">{item.name || t(`service_type.${item.service_type}`)}</span>

                <span className="block text-sm opacity-70">
                  {[
                    item.dueKm !== null
                      ? t("maintenance.due_at_km", { km: formatDistance(item.dueKm, prefs.length, language, t) })
                      : null,
                    item.dueDate !== null ? t("maintenance.due_on", { date: formatDate(item.dueDate, language) }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>

              <span className={`rounded-full px-3 py-1 text-sm ${item.status === "overdue" ? "bg-red-100" : "bg-yellow-100"}`}>
                {t(`status.${item.status}`)}
              </span>
            </button>
          ))
        )}

        <button className={link} onClick={() => go("maintenance")}>
          {t("home.maintenance")}
        </button>
      </section>

      <section className={card}>
        <div className="text-sm font-medium">{t("home.this_month")}</div>

        <div className="text-xl">{money(data.month ?? 0, prefs.currency, language)}</div>

        <button className={link} onClick={() => go("reports")}>
          {t("home.reports")}
        </button>

        <button className={link} onClick={() => go("history")}>
          {t("home.history")}
        </button>
      </section>

      <div className="flex flex-wrap gap-2">
        {ADD.map(({ kind, label }) => (
          <button key={kind} className="rounded bg-blue-600 px-4 py-2 text-white" onClick={() => push({ name: "log", carId, kind })}>
            {t(label)}
          </button>
        ))}
      </div>

      <button className={`${link} mt-4`} onClick={() => go("profile")}>
        {t("home.profile")}
      </button>
    </div>
  );
}
