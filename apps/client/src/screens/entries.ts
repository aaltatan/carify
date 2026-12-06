import type { Car } from "../data/repositories/cars";
import { type StoredRecord, toKm } from "../data/repositories/records";
import { type Sheet, toCsv } from "../domain/export";
import { fromMinor } from "../domain/money";
import { toSpends } from "../domain/reports";
import { labelKey, units } from "../domain/units";
import type { Prefs } from "../providers/prefs";
import { formatDate, formatDistance, money } from "../ui/format";

type T = (key: string, options?: Record<string, unknown>) => string;

/** What a History row is called: the service type, the expense category, or the kind. */
export function entryTitle(record: StoredRecord, t: T): string {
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

const odometerKm = (record: StoredRecord) => {
  const odometer = "odometer" in record.data ? record.data.odometer : undefined;

  return odometer ? toKm({ date: record.date, odometer_value: odometer.value, odometer_unit: odometer.unit }) : null;
};

const paidTo = (record: StoredRecord) => {
  switch (record.kind) {
    case "service":
      return record.data.performed_by;
    case "fuel":
    case "charging":
      return record.data.station;
    case "expense":
      return record.data.vendor;
    default:
      return undefined;
  }
};

/** Every entry as one CSV row, oldest first, with plain numbers a spreadsheet can add up. */
export function entriesCsv(records: readonly StoredRecord[], prefs: Prefs, t: T): string {
  const head = [
    t("log.date"),
    t("export.entry"),
    `${t("log.odometer")} (${t(labelKey("length", prefs.length))})`,
    `${t("log.amount")} (${prefs.currency})`,
    t("export.quantity"),
    t("export.unit"),
    t("log.vendor"),
    t("log.description"),
    t("log.notes"),
    t("export.parts"),
  ];

  const rows = [...records].reverse().map((record) => {
    const km = odometerKm(record);

    const spend = toSpends([record])[0];

    const quantity = record.kind === "fuel" ? record.data.volume : record.kind === "charging" ? record.data.energy : null;

    const texts = record.kind === "service" || record.kind === "expense" ? record.data : null;

    return [
      record.date,
      entryTitle(record, t),
      km === null ? "" : String(Math.round(units.convert(km, "length", "km", prefs.length))),
      spend ? String(fromMinor(spend.amount_minor, prefs.currency)) : "",
      quantity ? String(quantity.value) : "",
      quantity ? quantity.unit : "",
      paidTo(record) ?? "",
      texts?.description ?? "",
      texts?.notes ?? "",
      record.kind === "service" ? record.data.parts_replaced.join("; ") : "",
    ];
  });

  return toCsv([head, ...rows]);
}

/** The car's services, oldest first, as a page to print or hand over when selling the car. */
export function serviceSheet(car: Car, records: readonly StoredRecord[], prefs: Prefs, language: string, t: T): Sheet {
  const services = records.filter((r): r is StoredRecord<"service"> => r.kind === "service").reverse();

  const { profile } = car;

  const plate = profile.identifier?.license_plate?.value;

  const vin = profile.identifier?.vin;

  const total = services.reduce((sum, s) => sum + (s.data.cost_minor ?? 0), 0);

  return {
    lang: language,
    dir: language === "ar" ? "rtl" : "ltr",
    title: `${t("export.sheet_title")}: ${profile.make} ${profile.model} ${profile.year}`,
    facts: [
      ...(vin ? [[t("car.vin"), vin] as [string, string]] : []),
      ...(plate ? [[t("car.plate"), plate] as [string, string]] : []),
      [t("export.printed"), formatDate(new Date().toLocaleDateString("sv"), language)],
    ],
    head: [t("log.date"), t("log.service_type"), t("log.odometer"), t("log.shop"), t("export.parts"), t("log.cost")],
    rows: services.map((s) => {
      const km = odometerKm(s);

      return [
        formatDate(s.date, language),
        [entryTitle(s, t), s.data.description].filter(Boolean).join(": "),
        km === null ? "" : formatDistance(km, prefs.length, language, t),
        s.data.performed_by ?? "",
        s.data.parts_replaced.join(", "),
        s.data.cost_minor === undefined ? "" : money(s.data.cost_minor, prefs.currency, language),
      ];
    }),
    total: [t("reports.total"), money(total, prefs.currency, language)],
  };
}
