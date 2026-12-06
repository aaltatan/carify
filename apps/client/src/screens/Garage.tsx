import { useState } from "react";
import { carName } from "../data/repositories/cars";
import { today } from "../domain/dates";
import { isDue } from "../domain/maintenance/due";
import { useT } from "../i18n";
import { useNav } from "../app/nav";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDistance } from "../ui/format";
import { Icon } from "../ui/Icon";

export function Garage() {
  const { t, language } = useT();

  const push = useNav((s) => s.push);

  const { prefs, cars, afterWrite } = useApp();

  const [showArchived, setShowArchived] = useState(false);

  const garage = useLoad(async (app) =>
    Promise.all(
      (await app.cars.list()).map(async (car) => ({
        id: car.id,
        name: carName(car.profile),
        km: await app.records.currentKm(car.id),
        due: (await app.maintenance.dueList(car.id, today())).filter((item) => isDue(item.status)).length,
      })),
    ),
  );

  const archived = useLoad(async (app) =>
    (await app.cars.list({ includeArchived: true })).filter((car) => car.archived_at !== null),
  );

  if (garage === undefined || archived === undefined) {
    return null;
  }

  const addCar = (
    <button className={`btn ${garage.length === 0 ? "btn-primary" : "btn-secondary"}`} onClick={() => push({ name: "newCar" })}>
      <Icon name="plus" />

      {t("garage.add_car")}
    </button>
  );

  return (
    <div className="p-4">
      {garage.length === 0 ? (
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Icon name="car" className="size-8" />
          </span>

          <p className="max-w-xs text-muted">{t("garage.empty")}</p>

          {addCar}
        </div>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2">
            {garage.map((car) => (
              <li key={car.id}>
                <button
                  className="card flex w-full cursor-pointer items-center gap-3 p-4 text-start transition-colors hover:border-field"
                  onClick={() => push({ name: "car", carId: car.id })}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{car.name}</span>

                    <span className="num block text-sm text-muted">
                      {car.km === null ? t("home.no_km") : formatDistance(car.km, prefs.length, language, t)}
                    </span>

                    <span className={`chip mt-3 ${car.due > 0 ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>
                      {car.due > 0 ? t("garage.due_count", { count: car.due }) : t("garage.all_good")}
                    </span>
                  </span>

                  <Icon name="next" className="size-5 text-muted" />
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap gap-2">
            {addCar}

            {garage.length > 1 && (
              <button className="btn btn-secondary" onClick={() => push({ name: "reports" })}>
                {t("reports.all_cars")}
              </button>
            )}
          </div>
        </>
      )}

      {archived.length > 0 && (
        <div className="mt-8">
          <button
            className="btn btn-quiet -ms-3"
            aria-expanded={showArchived}
            onClick={() => setShowArchived(!showArchived)}
          >
            {t("garage.archived")} ({archived.length})
            <Icon name="down" className={`size-4 transition-transform ${showArchived ? "rotate-180" : ""}`} />
          </button>

          {showArchived && (
            <ul className="card mt-2 divide-y divide-line">
              {archived.map((car) => (
                <li key={car.id} className="flex items-center justify-between gap-3 py-1 ps-4 pe-1">
                  <span className="truncate text-muted">{carName(car.profile)}</span>

                  <button
                    className="btn btn-quiet"
                    onClick={async () => {
                      await cars.unarchive(car.id);

                      await afterWrite();
                    }}
                  >
                    {t("garage.restore")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
