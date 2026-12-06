import { useState } from "react";
import { useNav } from "../app/nav";
import { type StoredRecord, toKm } from "../data/repositories/records";
import { toSpends } from "../domain/reports";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDate, formatDistance, money } from "../ui/format";
import { Icon } from "../ui/Icon";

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

  const push = useNav((s) => s.push);

  const { records, prefs, afterWrite } = useApp();

  const list = useLoad((app) => app.records.list(carId), [carId]);

  const [deleting, setDeleting] = useState<string | null>(null);

  if (list === undefined) {
    return null;
  }

  if (list.length === 0) {
    return <p className="px-6 py-16 text-center text-muted">{t("reports.no_data")}</p>;
  }

  return (
    <div className="p-4 pb-12">
      <ul className="card divide-y divide-line">
        {list.map((item) => {
          const spend = toSpends([item])[0];

          const odometer = "odometer" in item.data ? item.data.odometer : undefined;

          return (
            <li key={item.id} className="ps-4 pe-1">
              <div className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate">{titleOf(item, t)}</div>

                  <div className="num text-sm text-muted">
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
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>

                {spend && <span className="num font-medium">{money(spend.amount_minor, prefs.currency, language)}</span>}

                <button
                  className="icon-btn text-muted hover:text-ink"
                  aria-label={`${t("common.edit")}: ${titleOf(item, t)}, ${formatDate(item.date, language)}`}
                  onClick={() => push({ name: "log", carId, kind: item.kind, recordId: item.id })}
                >
                  <Icon name="edit" />
                </button>

                <button
                  className="icon-btn text-muted hover:text-danger"
                  aria-label={`${t("common.delete")}: ${titleOf(item, t)}, ${formatDate(item.date, language)}`}
                  aria-expanded={deleting === item.id}
                  onClick={() => setDeleting(deleting === item.id ? null : item.id)}
                >
                  <Icon name="trash" />
                </button>
              </div>

              {/* The confirmation opens under its own row, so it is never off screen on a long list. */}
              {deleting === item.id && (
                <div role="alertdialog" aria-label={t("common.delete")} className="mb-3 me-3 flex flex-wrap justify-end gap-2">
                  <button className="btn btn-secondary" onClick={() => setDeleting(null)}>
                    {t("common.cancel")}
                  </button>

                  <button
                    className="btn btn-danger"
                    onClick={async () => {
                      await records.softDelete(item.id);

                      setDeleting(null);

                      await afterWrite();
                    }}
                  >
                    {t("common.delete")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
