import { useNav } from "../app/nav";
import { useApp } from "../providers/AppProvider";
import { CarFormView } from "../ui/CarFormView";

export function NewCar() {
  const reset = useNav((s) => s.reset);

  const { cars, prefs, afterWrite } = useApp();

  return (
    <CarFormView
      onSubmit={async (profile) => {
        const car = await cars.create(profile, { soonKm: prefs.soon_km, soonDays: prefs.soon_days });

        await afterWrite();

        reset({ name: "car", carId: car.id });
      }}
    />
  );
}
