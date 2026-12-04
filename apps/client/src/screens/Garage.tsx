import { useState } from "react";
import { carName } from "../data/repositories/cars";
import { today } from "../domain/dates";
import { useT } from "../i18n";
import { useNav } from "../app/nav";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDistance } from "../ui/format";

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
        due: (await app.maintenance.dueList(car.id, today())).filter((item) => item.status !== "ok").length,
      })),
    ),
  );

  const archived = useLoad(async (app) =>
    (await app.cars.list({ includeArchived: true })).filter((car) => car.archived_at !== null),
  );

  if (garage === undefined || archived === undefined) {
    return null;
  }

  return (
    <div className="p-4">
      {garage.length === 0 ? (
        <p className="p-6 text-center">{t("garage.empty")}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {garage.map((car) => (
            <li key={car.id}>
              <button
                className="w-full rounded-lg border border-black/10 p-4 text-start hover:bg-black/5"
                onClick={() => push({ name: "car", carId: car.id })}
              >
                <span className="block font-medium">{car.name}</span>

                <span className="block text-sm opacity-70">
                  {car.km === null ? t("home.no_km") : formatDistance(car.km, prefs.length, language, t)}
                </span>

                <span className="mt-2 inline-block rounded-full bg-black/5 px-3 py-1 text-sm">
                  {car.due > 0 ? t("garage.due_count", { count: car.due }) : t("garage.all_good")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <div className="mt-6">
          <button className="py-2 text-blue-600" onClick={() => setShowArchived(!showArchived)}>
            {t("garage.archived")}
          </button>

          {showArchived &&
            archived.map((car) => (
              <div key={car.id} className="flex items-center justify-between py-2">
                <span>{carName(car.profile)}</span>

                <button
                  className="px-2 text-blue-600"
                  onClick={async () => {
                    await cars.unarchive(car.id);

                    await afterWrite();
                  }}
                >
                  {t("garage.restore")}
                </button>
              </div>
            ))}
        </div>
      )}

      <button
        className="mt-6 rounded-full bg-blue-600 px-5 py-3 text-white"
        onClick={() => push({ name: "newCar" })}
      >
        {t("garage.add_car")}
      </button>
    </div>
  );
}
