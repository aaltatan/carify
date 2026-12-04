import { useState } from "react";
import { type StoredRecord, toKm } from "../data/repositories/records";
import { toSpends } from "../domain/reports";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDate, formatDistance, money } from "../ui/format";

function titleOf(record: StoredRecord, t: (key: string) => string): string {
  switch (record.kind) {
    case "service":
      return t(`service_type.${record.data.service_type}`);
    case "expense":
      return t(`expense_category.${record.data.category}`);
    case "fuel":
      return t("expense_category.fuel");
    case "charging":
      return t("expense_category.charging");
    default:
      return t("log.reading_title");
  }
}

/** Every entry of the car, newest first; deleting is a soft delete, so a later sync can carry it. */
export function History({ carId }: { carId: string }) {
  const { t, language } = useT();

  const { records, prefs, afterWrite } = useApp();

  const list = useLoad((app) => app.records.list(carId), [carId]);

  const [deleting, setDeleting] = useState<StoredRecord | null>(null);

  if (list === undefined) {
    return null;
  }

  return (
    <div className="p-4 pb-12">
      {list.length === 0 && <p>{t("reports.no_data")}</p>}

      {list.map((item) => {
        const spend = toSpends([item])[0];

        const odometer = "odometer" in item.data ? item.data.odometer : undefined;

        return (
          <div key={item.id} className="flex items-center justify-between border-b border-black/10 py-2">
            <div>
              <div>{titleOf(item, t)}</div>

              <div className="text-sm opacity-70">
                {[
                  formatDate(item.date, language),
                  odometer
                    ? formatDistance(
                        toKm({ date: item.date, odometer_value: odometer.value, odometer_unit: odometer.unit }),
                        prefs.length,
                        language,
                        t,
                      )
                    : null,
                  spend ? money(spend.amount_minor, prefs.currency, language) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>

            <button className="px-3 py-2 text-red-700" aria-label={t("common.delete")} onClick={() => setDeleting(item)}>
              {t("common.delete")}
            </button>
          </div>
        );
      })}

      {deleting !== null && (
        <div role="alertdialog" className="mt-4 rounded-lg border border-red-300 p-4">
          <p>
            {titleOf(deleting, t)} · {formatDate(deleting.date, language)}
          </p>

          <div className="mt-3 flex gap-3">
            <button className="px-3 py-2" onClick={() => setDeleting(null)}>
              {t("common.cancel")}
            </button>

            <button
              className="px-3 py-2 text-red-700"
              onClick={async () => {
                await records.softDelete(deleting.id);

                setDeleting(null);

                await afterWrite();
              }}
            >
              {t("common.delete")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
