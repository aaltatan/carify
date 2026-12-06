import { useState } from "react";
import { type LogPrefill, useNav } from "../app/nav";
import type { RecordKind } from "../data/repositories/records";
import { today } from "../domain/dates";
import { EXPENSE_CATEGORIES, type ExpenseCategory, SERVICE_TYPES, type ServiceType } from "../domain/enums";
import { toMinor } from "../domain/money";
import { parseLocaleNumber } from "../domain/numbers";
import { units } from "../domain/units";
import { useT } from "../i18n";
import { useApp, useLoad } from "../providers/AppProvider";
import { PREF_UNITS } from "../providers/prefs";
import {
  CheckField,
  DateField,
  focusFirstError,
  MoneyField,
  type QuantityInput,
  QuantityField,
  SaveBar,
  SelectField,
  TextField,
} from "../ui/fields";
import { formatDistance } from "../ui/format";

/** One form for every kind of entry; each asks for the odometer, which keeps "current km" fresh. */
export function Log({ carId, kind, atPurchase }: { carId: string; kind: RecordKind; atPurchase?: LogPrefill }) {
  const { t, language } = useT();

  const back = useNav((s) => s.back);

  const { records, prefs, afterWrite } = useApp();

  const data = useLoad(
    // Timed reminders are confirmed with Done, not covered by a service.
    async (app) => ({
      currentKm: await app.records.currentKm(carId),
      items: (await app.maintenance.list(carId)).filter((item) => item.schedule === null),
    }),
    [carId],
  );

  const [date, setDate] = useState(atPurchase?.date ?? today());

  const [odometer, setOdometer] = useState<QuantityInput>(
    atPurchase?.odometer
      ? { text: String(atPurchase.odometer.value), unit: atPurchase.odometer.unit }
      : { text: "", unit: prefs.length },
  );

  const [serviceType, setServiceType] = useState<ServiceType>(atPurchase ? "other" : "oil_change");

  // A purchase service starts with nothing ticked: the user says what it covered.
  const [covered, setCovered] = useState<Set<string> | null>(atPurchase ? new Set() : null);

  const [amount, setAmount] = useState("");

  const [volume, setVolume] = useState<QuantityInput>({ text: "", unit: prefs.volume });

  const [energy, setEnergy] = useState<QuantityInput>({ text: "", unit: "kWh" });

  const [full, setFull] = useState(true);

  const [category, setCategory] = useState<ExpenseCategory>("parking");

  const [vendor, setVendor] = useState("");

  const [parts, setParts] = useState("");

  const [description, setDescription] = useState(atPurchase ? t("maintenance.purchase_service") : "");

  const [notes, setNotes] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);

  if (data === undefined) {
    return null;
  }

  // Until the user ticks boxes themselves, a service covers the items of its own type.
  const coveredIds = covered ?? new Set(data.items.filter((i) => i.service_type === serviceType).map((i) => i.id));

  const allCovered = data.items.length > 0 && coveredIds.size === data.items.length;

  const odometerValue = parseLocaleNumber(odometer.text);

  const odometerKm = odometerValue === null ? null : units.convert(odometerValue, "length", odometer.unit, "km");

  const lower = odometerKm !== null && data.currentKm !== null && odometerKm < data.currentKm;

  const save = async () => {
    const found: Record<string, string> = {};

    const num = (key: string, text: string, required: boolean) => {
      const value = parseLocaleNumber(text);

      if (text.trim() !== "" && value === null) {
        found[key] = t("common.invalid");
      } else if (required && value === null) {
        found[key] = t("common.required");
      }

      return value ?? undefined;
    };

    const odo = num("odometer", odometer.text, kind === "reading");

    const money = num("amount", amount, kind === "expense");

    const minor = money === undefined ? undefined : toMinor(money, prefs.currency);

    const base = { date, odometer: odo === undefined ? undefined : { value: odo, unit: odometer.unit } };

    let write: () => Promise<string>;

    switch (kind) {
      case "service":
        write = () =>
          records.addService(
            carId,
            {
              ...base,
              service_type: serviceType,
              cost_minor: minor,
              performed_by: vendor.trim() || undefined,
              parts_replaced: parts
                .split(/[,،]/)
                .map((p) => p.trim())
                .filter(Boolean),
              description,
              notes,
            },
            [...coveredIds],
          );

        break;

      case "fuel": {
        const v = num("volume", volume.text, true);

        write = () =>
          records.addFuel(carId, {
            ...base,
            volume: { value: v, unit: volume.unit },
            total_price_minor: minor,
            station: vendor.trim() || undefined,
            is_full_tank: full,
          });

        break;
      }

      case "charging": {
        const e = num("energy", energy.text, true);

        write = () =>
          records.addCharging(carId, {
            ...base,
            energy: { value: e, unit: energy.unit },
            total_price_minor: minor,
            station: vendor.trim() || undefined,
            is_full_charge: full,
          });

        break;
      }

      case "expense":
        write = () =>
          records.addExpense(carId, {
            ...base,
            category,
            amount_minor: minor,
            vendor: vendor.trim() || undefined,
            description,
            notes,
          });

        break;

      default:
        write = () => records.addReading(carId, base);
    }

    setErrors(found);

    if (Object.keys(found).length > 0) {
      focusFirstError();

      return;
    }

    setSaving(true);

    try {
      await write();

      await afterWrite();

      back();
    } catch {
      setErrors({ form: t("common.invalid") });
    } finally {
      setSaving(false);
    }
  };

  const amountLabel = kind === "service" ? t("log.cost") : kind === "expense" ? t("log.amount") : t("log.total_price");

  return (
    <div className="px-4 pt-4">
      {atPurchase && <p className="mb-4 text-sm text-muted">{t("log.purchase_hint")}</p>}

      <DateField label={t("log.date")} value={date} onChange={setDate} />

      <QuantityField
        label={t("log.odometer")}
        family="length"
        value={odometer}
        onChange={setOdometer}
        error={errors.odometer}
        unitsShown={PREF_UNITS.length}
      />

      {lower && (
        <p role="status" className="-mt-2 mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          {t("log.lower_km_warning", { km: formatDistance(data.currentKm ?? 0, prefs.length, language, t) })}
        </p>
      )}

      {kind === "service" && (
        <>
          <SelectField
            label={t("log.service_type")}
            value={serviceType}
            options={SERVICE_TYPES.map((v) => ({ value: v, label: t(`service_type.${v}`) }))}
            onChange={(v) => {
              setServiceType(v);

              setCovered(null);
            }}
          />

          <fieldset className="card mb-4 px-4 py-2">
            <legend className="px-1 text-sm font-medium">{t("log.covers")}</legend>

            <button
              type="button"
              className="btn btn-quiet -ms-2"
              onClick={() => setCovered(allCovered ? new Set() : new Set(data.items.map((i) => i.id)))}
            >
              {allCovered ? t("log.select_none") : t("log.select_all")}
            </button>

            <div className="grid sm:grid-cols-2 sm:gap-x-4">
              {data.items.map((item) => (
                <CheckField
                  key={item.id}
                  label={item.name || t(`service_type.${item.service_type}`)}
                  checked={coveredIds.has(item.id)}
                  onChange={(on) => {
                    const next = new Set(coveredIds);

                    if (on) {
                      next.add(item.id);
                    } else {
                      next.delete(item.id);
                    }

                    setCovered(next);
                  }}
                />
              ))}
            </div>
          </fieldset>
        </>
      )}

      {kind === "fuel" && (
        <QuantityField
          label={t("log.volume")}
          family="volume"
          value={volume}
          onChange={setVolume}
          error={errors.volume}
          unitsShown={PREF_UNITS.volume}
        />
      )}

      {kind === "charging" && (
        <QuantityField
          label={t("log.energy")}
          family="energy"
          value={energy}
          onChange={setEnergy}
          error={errors.energy}
          unitsShown={["kWh"]}
        />
      )}

      {kind === "expense" && (
        <SelectField
          label={t("log.category")}
          value={category}
          options={EXPENSE_CATEGORIES.map((v) => ({ value: v, label: t(`expense_category.${v}`) }))}
          onChange={setCategory}
        />
      )}

      {kind !== "reading" && (
        <MoneyField label={amountLabel} currency={prefs.currency} value={amount} onChange={setAmount} error={errors.amount} />
      )}

      {(kind === "fuel" || kind === "charging") && (
        <div className="mb-4">
          <CheckField label={kind === "fuel" ? t("log.full_tank") : t("log.full_charge")} checked={full} onChange={setFull} />
        </div>
      )}

      {kind !== "reading" && (
        <TextField
          label={kind === "service" ? t("log.shop") : kind === "expense" ? t("log.vendor") : t("log.station")}
          value={vendor}
          onChange={setVendor}
        />
      )}

      {kind === "service" && <TextField label={t("log.parts")} value={parts} onChange={setParts} />}

      {(kind === "service" || kind === "expense") && (
        <>
          <TextField label={t("log.description")} value={description} onChange={setDescription} />

          <TextField label={t("log.notes")} value={notes} onChange={setNotes} multiline />
        </>
      )}

      <SaveBar>
        {errors.form !== undefined && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {errors.form}
          </p>
        )}

        <button type="button" className="btn btn-primary w-full" onClick={save} disabled={saving}>
          {t("common.save")}
        </button>
      </SaveBar>
    </div>
  );
}
