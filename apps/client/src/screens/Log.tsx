import { useState } from "react";
import { type LogPrefill, useNav } from "../app/nav";
import type { StoredItem } from "../data/repositories/maintenance";
import type { Reading, RecordKind, StoredRecord } from "../data/repositories/records";
import { today } from "../domain/dates";
import { EXPENSE_CATEGORIES, type ExpenseCategory, SERVICE_TYPES, type ServiceType } from "../domain/enums";
import { fromMinor, toMinor } from "../domain/money";
import { parseLocaleNumber } from "../domain/numbers";
import type { ChargingLog, Expense, FuelLog, ServiceRecord } from "../domain/schemas";
import { type Quantity, units } from "../domain/units";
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

type Props = { carId: string; kind: RecordKind; recordId?: string; atPurchase?: LogPrefill };

type Loaded = { currentKm: number | null; items: StoredItem[]; record: StoredRecord | null; covered: string[] | null };

/** Any kind's data, read field by field to fill the form when an entry is edited. */
type AnyData = Partial<ServiceRecord & FuelLog & ChargingLog & Expense & Reading>;

const quantityText = (q: Quantity | undefined, unit: string): QuantityInput =>
  q ? { text: String(q.value), unit: q.unit } : { text: "", unit };

/** One form for every kind of entry, new or edited; each asks for the odometer, which keeps "current km" fresh. */
export function Log({ carId, kind, recordId, atPurchase }: Props) {
  const data = useLoad(
    async (app): Promise<Loaded> => {
      const record = recordId === undefined ? null : await app.records.get(recordId);

      return {
        currentKm: await app.records.currentKm(carId),
        // Timed reminders are confirmed with Done, not covered by a service.
        items: (await app.maintenance.list(carId)).filter((item) => item.schedule === null),
        record,
        covered: record?.kind === "service" ? await app.records.coveredItemIds(record.id) : null,
      };
    },
    [carId, recordId],
  );

  if (data === undefined) {
    return null;
  }

  return <LogForm carId={carId} kind={kind} atPurchase={atPurchase} data={data} />;
}

function LogForm({ carId, kind, atPurchase, data }: Omit<Props, "recordId"> & { data: Loaded }) {
  const { t, language } = useT();

  const back = useNav((s) => s.back);

  const { records, prefs, afterWrite } = useApp();

  const { record } = data;

  const d = (record?.data ?? {}) as AnyData;

  const [date, setDate] = useState(d.date ?? atPurchase?.date ?? today());

  const [odometer, setOdometer] = useState(quantityText(d.odometer ?? atPurchase?.odometer, prefs.length));

  const [serviceType, setServiceType] = useState<ServiceType>(d.service_type ?? (atPurchase ? "other" : "oil_change"));

  // A purchase service starts with nothing ticked: the user says what it covered.
  const [covered, setCovered] = useState<Set<string> | null>(data.covered ? new Set(data.covered) : atPurchase ? new Set() : null);

  const paid = d.cost_minor ?? d.total_price_minor ?? d.amount_minor;

  const [amount, setAmount] = useState(paid === undefined ? "" : String(fromMinor(paid, prefs.currency)));

  const [volume, setVolume] = useState(quantityText(d.volume, prefs.volume));

  const [energy, setEnergy] = useState(quantityText(d.energy, "kWh"));

  const [full, setFull] = useState(d.is_full_tank ?? d.is_full_charge ?? true);

  const [category, setCategory] = useState<ExpenseCategory>(d.category ?? "parking");

  const [vendor, setVendor] = useState(d.performed_by ?? d.station ?? d.vendor ?? "");

  const [parts, setParts] = useState((d.parts_replaced ?? []).join(", "));

  const [description, setDescription] = useState(d.description ?? (atPurchase ? t("maintenance.purchase_service") : ""));

  const [notes, setNotes] = useState(d.notes ?? "");

  const [errors, setErrors] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);

  // Until the user ticks boxes themselves, a service covers the items of its own type.
  const coveredIds = covered ?? new Set(data.items.filter((i) => i.service_type === serviceType).map((i) => i.id));

  const allCovered = data.items.length > 0 && data.items.every((i) => coveredIds.has(i.id));

  const odometerValue = parseLocaleNumber(odometer.text);

  const odometerKm = odometerValue === null ? null : units.convert(odometerValue, "length", odometer.unit, "km");

  // An edited old entry is lower than today's reading by nature, so the typo warning is for new entries.
  const lower = record === null && odometerKm !== null && data.currentKm !== null && odometerKm < data.currentKm;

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

    let input: object;

    switch (kind) {
      case "service":
        input = {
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
        };

        break;

      case "fuel":
        input = {
          ...base,
          volume: { value: num("volume", volume.text, true), unit: volume.unit },
          total_price_minor: minor,
          station: vendor.trim() || undefined,
          is_full_tank: full,
        };

        break;

      case "charging":
        input = {
          ...base,
          energy: { value: num("energy", energy.text, true), unit: energy.unit },
          total_price_minor: minor,
          station: vendor.trim() || undefined,
          is_full_charge: full,
        };

        break;

      case "expense":
        input = { ...base, category, amount_minor: minor, vendor: vendor.trim() || undefined, description, notes };

        break;

      default:
        input = base;
    }

    setErrors(found);

    if (Object.keys(found).length > 0) {
      focusFirstError();

      return;
    }

    const add = {
      service: () => records.addService(carId, input, [...coveredIds]),
      fuel: () => records.addFuel(carId, input),
      charging: () => records.addCharging(carId, input),
      expense: () => records.addExpense(carId, input),
      reading: () => records.addReading(carId, input),
    };

    setSaving(true);

    try {
      // Fields the form doesn't show (a v1 price per litre, say) are kept from the stored entry.
      if (record !== null) {
        await records.update(record.id, { ...record.data, ...input }, kind === "service" ? [...coveredIds] : undefined);
      } else {
        await add[kind]();
      }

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
