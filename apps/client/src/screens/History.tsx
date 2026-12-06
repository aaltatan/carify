import { useState } from "react";
import { useNav } from "../app/nav";
import { fileDay, saveTextFile } from "../data/backupFiles";
import { type RecordKind, type StoredRecord, toKm } from "../data/repositories/records";
import { sheetHtml } from "../domain/export";
import { toSpends } from "../domain/reports";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { formatDate, formatDistance, formatQuantity, money } from "../ui/format";
import { Icon } from "../ui/Icon";
import { entriesCsv, entryTitle, serviceSheet } from "./entries";

const KINDS: RecordKind[] = ["service", "fuel", "charging", "expense", "reading"];

type T = (key: string, options?: Record<string, unknown>) => string;

/** The second line of a row: who was paid, what it was, and how much fuel or energy. */
function detailsOf(record: StoredRecord, language: string, t: T): string {
  switch (record.kind) {
    case "service":
      return [record.data.performed_by, record.data.description].filter(Boolean).join(" · ");
    case "expense":
      return [record.data.vendor, record.data.description].filter(Boolean).join(" · ");
    case "fuel":
      return [formatQuantity(record.data.volume, "volume", language, t), record.data.station].filter(Boolean).join(" · ");
    case "charging":
      return [formatQuantity(record.data.energy, "energy", language, t), record.data.station].filter(Boolean).join(" · ");
    default:
      return "";
  }
}

/** Every entry of the car, newest first; deleting is a soft delete, so a later sync can carry it. */
export function History({ carId }: { carId: string }) {
  const { t, language } = useT();

  const push = useNav((s) => s.push);

  const { records, prefs, afterWrite } = useApp();

  const list = useLoad((app) => app.records.list(carId), [carId]);

  const car = useLoad((app) => app.cars.get(carId), [carId]);

  const [message, setMessage] = useState<{ text: string; error: boolean }>();

  const [deleting, setDeleting] = useState<string | null>(null);

  const [kind, setKind] = useState<RecordKind | null>(null);

  if (list === undefined || car === undefined) {
    return null;
  }

  if (list.length === 0) {
    return <p className="px-6 py-16 text-center text-muted">{t("reports.no_data")}</p>;
  }

  const exportFile = async (name: string, extension: string, make: () => string) => {
    try {
      if (await saveTextFile(`${name}-${fileDay()}.${extension}`, [{ name, extensions: [extension] }], make)) {
        setMessage({ text: t("export.saved"), error: false });
      }
    } catch (error) {
      console.warn("export not saved", error);

      setMessage({ text: t("export.failed"), error: true });
    }
  };

  const fileName = car === null ? "carify" : `carify-${car.profile.make}-${car.profile.model}`.replace(/[^\p{L}\p{N}-]+/gu, "-");

  const present = KINDS.filter((k) => list.some((r) => r.kind === k));

  const shown = kind === null ? list : list.filter((r) => r.kind === kind);

  const chip =
    "min-h-11 cursor-pointer rounded-full border border-line bg-surface px-4 transition-colors hover:bg-sunken aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink";

  return (
    <div className="p-4 pb-12">
      <div className="mb-4 flex flex-wrap gap-2">
        <button className="btn btn-secondary" onClick={() => exportFile(fileName, "csv", () => entriesCsv(list, prefs, t))}>
          {t("export.csv")}
        </button>

        {car !== null && list.some((r) => r.kind === "service") && (
          <button
            className="btn btn-secondary"
            onClick={() => exportFile(`${fileName}-services`, "html", () => sheetHtml(serviceSheet(car, list, prefs, language, t)))}
          >
            {t("export.sheet")}
          </button>
        )}
      </div>

      {message && (
        <p role="status" className={`-mt-2 mb-4 text-sm ${message.error ? "text-danger" : "text-ok"}`}>
          {message.text}
        </p>
      )}

      {present.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t("history.filter")}>
          {[null, ...present].map((k) => (
            <button key={k ?? "all"} aria-pressed={kind === k} className={chip} onClick={() => setKind(k)}>
              {t(`history.kind_${k ?? "all"}`)}
            </button>
          ))}
        </div>
      )}

      <ul className="card divide-y divide-line">
        {shown.map((item) => {
          const spend = toSpends([item])[0];

          const odometer = "odometer" in item.data ? item.data.odometer : undefined;

          const details = detailsOf(item, language, t);

          return (
            <li key={item.id} className="ps-4 pe-1">
              <div className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate">{entryTitle(item, t)}</div>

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

                  {details !== "" && <div className="truncate text-sm text-muted">{details}</div>}
                </div>

                {spend && <span className="num font-medium">{money(spend.amount_minor, prefs.currency, language)}</span>}

                <button
                  className="icon-btn text-muted hover:text-ink"
                  aria-label={`${t("common.edit")}: ${entryTitle(item, t)}, ${formatDate(item.date, language)}`}
                  onClick={() => push({ name: "log", carId, kind: item.kind, recordId: item.id })}
                >
                  <Icon name="edit" />
                </button>

                <button
                  className="icon-btn text-muted hover:text-danger"
                  aria-label={`${t("common.delete")}: ${entryTitle(item, t)}, ${formatDate(item.date, language)}`}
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
