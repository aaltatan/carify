import { useNav } from "../app/nav";
import { useApp } from "../providers/AppProvider";
import { CarFormView } from "../ui/CarFormView";

export function NewCar() {
  const { reset, push } = useNav();

  const { cars, prefs, afterWrite } = useApp();

  return (
    <CarFormView
      onSubmit={async (profile) => {
        const car = await cars.create(profile, { soonKm: prefs.soon_km, soonDays: prefs.soon_days });

        await afterWrite();

        // The new car opens above the garage, so Back (and Android's back button) leads there.
        reset({ name: "garage" });

        push({ name: "car", carId: car.id });
      }}
    />
  );
}
