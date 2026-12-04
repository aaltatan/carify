import type { ComponentType } from "react";
import { useT } from "../i18n";
import { CarHome } from "../screens/CarHome";
import { Garage } from "../screens/Garage";
import { NewCar } from "../screens/NewCar";
import { Profile } from "../screens/Profile";
import type { Screen } from "./nav";

/** i18n key of a screen's title. */
export function titleKey(screen: Screen): string {
  switch (screen.name) {
    case "garage":
    case "car":
      return "garage.title";
    case "newCar":
      return "car.new_title";
    case "profile":
      return "car.profile_title";
    case "history":
      return "home.history";
    case "maintenance":
      return "maintenance.title";
    case "reports":
      return "reports.title";
    case "settings":
      return "settings.title";
    case "log":
      return `log.${screen.kind}_title`;
  }
}

// Tasks 6-7 replace these placeholders with the real screens.
function Placeholder({ screen }: { screen: Screen }) {
  const { t } = useT();

  return <h1 className="p-4 text-xl font-bold">{t(titleKey(screen))}</h1>;
}

const carOf = (screen: Screen) => ("carId" in screen ? screen.carId : "");

export const SCREENS: Record<Screen["name"], ComponentType<{ screen: Screen }>> = {
  garage: Garage,
  newCar: NewCar,
  settings: Placeholder,
  car: ({ screen }) => <CarHome carId={carOf(screen)} />,
  profile: ({ screen }) => <Profile carId={carOf(screen)} />,
  history: Placeholder,
  maintenance: Placeholder,
  reports: Placeholder,
  log: Placeholder,
};
