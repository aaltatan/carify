import { carName } from "../data/repositories/cars";
import { useT } from "../i18n";
import { useLoad } from "../providers/AppProvider";
import { useNav } from "./nav";
import { SCREENS, titleKey } from "./screens";

/** Cars (active first) and Settings, shown from 768 px up (Tailwind `md`). */
function Sidebar() {
  const { t } = useT();

  const reset = useNav((s) => s.reset);

  const cars = useLoad((app) => app.cars.list({ includeArchived: true }));

  const sorted = [...(cars ?? [])].sort((a, b) => Number(a.archived_at !== null) - Number(b.archived_at !== null));

  const item = "w-full rounded px-3 py-2 text-start hover:bg-black/5";

  return (
    <nav className="hidden w-60 shrink-0 flex-col gap-1 overflow-y-auto border-e border-black/10 p-2 md:flex">
      <button className={item} onClick={() => reset({ name: "garage" })}>
        {t("garage.title")}
      </button>

      {sorted.map((car) => (
        <button
          key={car.id}
          className={`${item} ${car.archived_at ? "opacity-60" : ""}`}
          onClick={() => reset({ name: "car", carId: car.id })}
        >
          {carName(car.profile)}
        </button>
      ))}

      <button className={`${item} mt-auto`} onClick={() => reset({ name: "settings" })}>
        {t("garage.settings")}
      </button>
    </nav>
  );
}

export function Shell() {
  const { t } = useT();

  const stack = useNav((s) => s.stack);

  const push = useNav((s) => s.push);

  const top = stack[stack.length - 1] ?? { name: "garage" as const };

  const Screen = SCREENS[top.name];

  const carId = top.name === "car" ? top.carId : null;

  const car = useLoad((app) => (carId ? app.cars.get(carId) : Promise.resolve(null)), [carId]);

  // A car's home is titled with the car; until it loads (or for another car's stale value), the generic title.
  const title = car && car.id === carId ? carName(car.profile) : t(titleKey(top));

  return (
    <div className="flex h-full">
      <Sidebar />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-black/10 p-2 md:hidden">
          {stack.length > 1 && (
            <button aria-label={t("common.back")} className="px-2 py-1" onClick={() => history.back()}>
              <span className="inline-block rtl:rotate-180">←</span>
            </button>
          )}

          <span className="flex-1 font-bold">{title}</span>

          {top.name === "garage" && (
            <>
              <button aria-label={t("garage.add_car")} className="px-2 py-1" onClick={() => push({ name: "newCar" })}>
                +
              </button>

              <button aria-label={t("settings.title")} className="px-2 py-1" onClick={() => push({ name: "settings" })}>
                ⚙
              </button>
            </>
          )}
        </header>

        <div className="flex-1 overflow-y-auto">
          <Screen screen={top} />
        </div>
      </main>
    </div>
  );
}
