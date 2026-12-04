import { useState } from "react";
import { useNav } from "../app/nav";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { CarFormView } from "../ui/CarFormView";

export function Profile({ carId }: { carId: string }) {
  const { t } = useT();

  const reset = useNav((s) => s.reset);

  const { cars, afterWrite } = useApp();

  const [confirming, setConfirming] = useState(false);

  const car = useLoad((app) => app.cars.get(carId), [carId]);

  if (!car) {
    return null;
  }

  // Archiving hides the car from the garage, so it asks first; it can be restored there.
  const footer = confirming ? (
    <div role="alertdialog" className="mt-6 rounded-lg border border-red-300 p-4">
      <p>{t("car.archive_confirm")}</p>

      <div className="mt-3 flex gap-3">
        <button className="px-3 py-2" onClick={() => setConfirming(false)}>
          {t("common.cancel")}
        </button>

        <button
          className="px-3 py-2 text-red-700"
          onClick={async () => {
            await cars.archive(carId);

            await afterWrite();

            reset({ name: "garage" });
          }}
        >
          {t("car.archive")}
        </button>
      </div>
    </div>
  ) : (
    <button className="mt-6 text-red-700" onClick={() => setConfirming(true)}>
      {t("car.archive")}
    </button>
  );

  return (
    <CarFormView
      key={car.updated_at}
      initial={car.profile}
      onSubmit={async (profile) => {
        await cars.update(carId, profile);

        await afterWrite();

        history.back();
      }}
      footer={footer}
    />
  );
}
