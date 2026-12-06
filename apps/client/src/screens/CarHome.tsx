import { fuelOf } from "../data/repositories/cars";
import { today } from "../domain/dates";
import type { RecordKind } from "../data/repositories/records";
import type { FuelType } from "../domain/enums";
import { isDue } from "../domain/maintenance/due";
import { toSpends, totalsByMonth } from "../domain/reports";
import { useT } from "../i18n";
import { useNav } from "../app/nav";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDate, formatDistance, money } from "../ui/format";
import { Icon, type IconName } from "../ui/Icon";

const DUE_SHOWN = 5;

const ADD: { kind: RecordKind; label: string; icon: IconName; skip: FuelType[] }[] = [
  { kind: "fuel", label: "home.add_fuel", icon: "fuel", skip: ["electric"] },
  { kind: "charging", label: "home.add_charging", icon: "charging", skip: ["gasoline", "diesel", "hybrid"] },
  { kind: "service", label: "home.add_service", icon: "service", skip: [] },
  { kind: "expense", label: "home.add_expense", icon: "expense", skip: [] },
];

const card = "card p-4";

export function CarHome({ carId }: { carId: string }) {
  const { t, language } = useT();

  const push = useNav((s) => s.push);

  const { prefs, maintenance, afterWrite } = useApp();

  const done = async (id: string) => {
    await maintenance.markDone(id);

    await afterWrite();
  };

  const data = useLoad(
    async (app) => {
      const now = today();

      const items = await app.maintenance.dueList(carId, now);

      return {
        car: await app.cars.get(carId),
        km: await app.records.currentKm(carId),
        due: items.filter((item) => isDue(item.status)),
        unknown: items.filter((item) => item.status === "unknown").length,
        month: totalsByMonth(toSpends(await app.records.list(carId)), Number(now.slice(0, 4)))[Number(now.slice(5, 7)) - 1],
      };
    },
    [carId],
  );

  if (!data?.car) {
    return null;
  }

  const go = (name: "maintenance" | "reports" | "history" | "profile") => push({ name, carId });

  // A gasoline car is never charged and an electric one never fuelled, so those buttons stay away.
  const fuel = fuelOf(data.car.profile);

  const adds = ADD.filter((add) => !add.skip.includes(fuel));

  return (
    <div className="space-y-4 p-4 pb-12">
      <section className={`${card} flex flex-wrap items-center gap-3`}>
        <div className="min-w-0 flex-1">
          <div className="text-sm text-muted">{t("home.current_km")}</div>

          <div className="num text-3xl font-semibold tracking-tight">
            {data.km === null ? t("home.no_km") : formatDistance(data.km, prefs.length, language, t)}
          </div>
        </div>

        <button className="btn btn-secondary" onClick={() => push({ name: "log", carId, kind: "reading" })}>
          <Icon name="gauge" />

          {t("home.update_km")}
        </button>
      </section>

      <div className={`grid gap-2 ${adds.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
        {adds.map(({ kind, label, icon }) => (
          <button
            key={kind}
            className="card flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 p-3 font-medium transition-colors hover:border-field hover:bg-sunken"
            onClick={() => push({ name: "log", carId, kind })}
          >
            <Icon name={icon} className="size-6 text-accent" />

            {t(label)}
          </button>
        ))}
      </div>

      <section className={card}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{t("home.due_title")}</h2>

          <button className="btn btn-quiet -me-2" onClick={() => go("maintenance")}>
            {t("home.maintenance")}

            <Icon name="next" className="size-4" />
          </button>
        </div>

        {data.due.length === 0 ? (
          <p className="flex items-center gap-2 text-muted">
            <Icon name="check" className="size-5 text-ok" />

            {t("home.nothing_due")}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {data.due.slice(0, DUE_SHOWN).map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <button className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 py-2.5 text-start" onClick={() => go("maintenance")}>
                  <span className="min-w-0">
                    <span className="block">{item.name || t(`service_type.${item.service_type}`)}</span>

                    <span className="num block text-sm text-muted">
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

                  {item.schedule === null && (
                    <span className={`chip ${item.status === "overdue" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}`}>
                      {t(`status.${item.status}`)}
                    </span>
                  )}
                </button>

                {/* A timed reminder is confirmed right here; other items are done by logging a service. */}
                {item.schedule !== null && (
                  <button className="btn btn-secondary" onClick={() => done(item.id)}>
                    <Icon name="check" />

                    {t("maintenance.done")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {data.unknown > 0 && (
          <button className="btn btn-quiet -ms-2 mt-1 text-muted" onClick={() => go("maintenance")}>
            {t("home.unknown_count", { count: data.unknown })}
          </button>
        )}
      </section>

      <section className={card}>
        <div className="text-sm text-muted">{t("home.this_month")}</div>

        <div className="num text-2xl font-semibold tracking-tight">{money(data.month ?? 0, prefs.currency, language)}</div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-secondary" onClick={() => go("reports")}>
            {t("home.reports")}
          </button>

          <button className="btn btn-secondary" onClick={() => go("history")}>
            {t("home.history")}
          </button>
        </div>
      </section>

      <button className={`${card} flex w-full cursor-pointer items-center justify-between gap-3 text-start transition-colors hover:border-field`} onClick={() => go("profile")}>
        <span className="flex items-center gap-3 font-medium">
          <Icon name="car" className="size-5 text-muted" />

          {t("home.profile")}
        </span>

        <Icon name="next" className="size-5 text-muted" />
      </button>
    </div>
  );
}
