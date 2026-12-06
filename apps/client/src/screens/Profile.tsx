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
    <div role="alertdialog" aria-label={t("car.archive")} className="mt-6 rounded-xl border border-danger/40 bg-danger-soft p-4">
      <p>{t("car.archive_confirm")}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-secondary" onClick={() => setConfirming(false)}>
          {t("common.cancel")}
        </button>

        <button
          className="btn btn-danger"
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
    <button className="btn mt-6 -ms-4 px-4 text-danger hover:bg-danger-soft" onClick={() => setConfirming(true)}>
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
