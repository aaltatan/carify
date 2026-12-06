import type { ComponentType } from "react";
import { CarHome } from "../screens/CarHome";
import { Garage } from "../screens/Garage";
import { History } from "../screens/History";
import { Log } from "../screens/Log";
import { Maintenance } from "../screens/Maintenance";
import { NewCar } from "../screens/NewCar";
import { Profile } from "../screens/Profile";
import { Reports } from "../screens/Reports";
import { Settings } from "../screens/Settings";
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
      return screen.recordId === undefined ? `log.${screen.kind}_title` : "log.edit_title";
  }
}

const carOf = (screen: Screen) => ("carId" in screen ? (screen.carId ?? "") : "");

export const SCREENS: Record<Screen["name"], ComponentType<{ screen: Screen }>> = {
  garage: Garage,
  newCar: NewCar,
  settings: Settings,
  car: ({ screen }) => <CarHome carId={carOf(screen)} />,
  profile: ({ screen }) => <Profile carId={carOf(screen)} />,
  history: ({ screen }) => <History carId={carOf(screen)} />,
  maintenance: ({ screen }) => <Maintenance carId={carOf(screen)} />,
  reports: ({ screen }) => (screen.name === "reports" ? <Reports carId={screen.carId} /> : null),
  log: ({ screen }) =>
    screen.name === "log" ? (
      <Log
        key={`${screen.kind}:${screen.recordId ?? ""}`}
        carId={screen.carId}
        kind={screen.kind}
        recordId={screen.recordId}
        atPurchase={screen.atPurchase}
      />
    ) : null,
};
