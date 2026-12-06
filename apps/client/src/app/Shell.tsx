import { carName } from "../data/repositories/cars";
import { useT } from "../i18n";
import { useLoad } from "../providers/AppProvider";
import { Icon } from "../ui/Icon";
import { type Screen, useNav } from "./nav";
import { SCREENS, titleKey } from "./screens";

const carOf = (screen: Screen) => ("carId" in screen ? screen.carId : null);

/** Cars (active first), Add car and Settings, shown from 768 px up (Tailwind `md`). */
function Sidebar({ top }: { top: Screen }) {
  const { t } = useT();

  const reset = useNav((s) => s.reset);

  const cars = useLoad((app) => app.cars.list({ includeArchived: true }));

  const sorted = [...(cars ?? [])].sort((a, b) => Number(a.archived_at !== null) - Number(b.archived_at !== null));

  const item =
    "flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-start transition-colors hover:bg-sunken aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-accent";

  const current = (on: boolean) => (on ? ("page" as const) : undefined);

  return (
    <nav className="hidden w-64 shrink-0 flex-col gap-1 overflow-y-auto border-e border-line bg-surface p-3 md:flex">
      <div className="mb-3 px-3 pt-1 text-lg font-semibold tracking-tight">Carify</div>

      <button className={item} aria-current={current(top.name === "garage")} onClick={() => reset({ name: "garage" })}>
        <Icon name="car" />

        {t("garage.title")}
      </button>

      {sorted.map((car) => (
        <button
          key={car.id}
          className={`${item} ps-11 ${car.archived_at ? "text-muted" : ""}`}
          aria-current={current(carOf(top) === car.id)}
          onClick={() => reset({ name: "car", carId: car.id })}
        >
          <span className="truncate">{carName(car.profile)}</span>
        </button>
      ))}

      <button className={`${item} text-accent`} aria-current={current(top.name === "newCar")} onClick={() => reset({ name: "newCar" })}>
        <Icon name="plus" />

        {t("garage.add_car")}
      </button>

      <button
        className={`${item} mt-auto`}
        aria-current={current(top.name === "settings")}
        onClick={() => reset({ name: "settings" })}
      >
        <Icon name="settings" />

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
      <Sidebar top={top} />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 items-center gap-1 border-b border-line bg-surface px-2 pt-[env(safe-area-inset-top)]">
          {stack.length > 1 && (
            <button aria-label={t("common.back")} className="icon-btn" onClick={() => history.back()}>
              <Icon name="back" />
            </button>
          )}

          <h1 className={`flex-1 truncate text-lg font-semibold ${stack.length > 1 ? "" : "ps-2"}`}>{title}</h1>

          {top.name === "garage" && (
            <div className="flex md:hidden">
              <button aria-label={t("garage.add_car")} className="icon-btn" onClick={() => push({ name: "newCar" })}>
                <Icon name="plus" />
              </button>

              <button aria-label={t("settings.title")} className="icon-btn" onClick={() => push({ name: "settings" })}>
                <Icon name="settings" />
              </button>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl">
            <Screen screen={top} />
          </div>
        </div>
      </main>
    </div>
  );
}
