import { type ReactNode, useState } from "react";
import { useT } from "../i18n";

import {
  ASPIRATION_TYPES,
  BODY_STYLES,
  DRIVETRAIN_TYPES,
  FUEL_TYPES,
  LICENSE_PLATE_TYPES,
  PURCHASE_STATUSES,
  TRANSMISSION_TYPES,
} from "../domain/enums";
import type { VehicleProfile } from "../domain/schemas";
import { useApp } from "../providers/AppProvider";
import { PREF_UNITS } from "../providers/prefs";
import { type CarForm, type CarFormErrors, emptyCarForm, fromCarForm, toCarForm } from "./carForm";
import { DateField, MoneyField, NumberField, QuantityField, SelectField, TextField } from "./fields";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="my-2">
      <summary className="cursor-pointer py-2 font-medium">{title}</summary>

      {children}
    </details>
  );
}

type Props = { initial?: VehicleProfile; onSubmit: (profile: VehicleProfile) => Promise<void>; footer?: ReactNode };

/** The one car form, used to add a car and to edit its profile. Only make, model and year are required. */
export function CarFormView({ initial, onSubmit, footer }: Props) {
  const { t } = useT();

  const { prefs } = useApp();

  const [form, setForm] = useState<CarForm>(() => (initial ? toCarForm(initial, prefs) : emptyCarForm(prefs)));

  const [errors, setErrors] = useState<CarFormErrors>({});

  const [saving, setSaving] = useState(false);

  const set =
    <K extends keyof CarForm>(key: K) =>
    (value: CarForm[K]) =>
      setForm((f) => ({ ...f, [key]: value }));

  const err = (key: keyof CarForm) =>
    errors[key] === undefined ? undefined : errors[key] === "required" ? t("common.required") : t("common.invalid");

  const options = <V extends string>(group: string, values: readonly V[]) =>
    values.map((value) => ({ value, label: t(`${group}.${value}`) }));

  const save = async () => {
    const result = fromCarForm(form, prefs);

    if (!result.ok) {
      setErrors(result.errors);

      return;
    }

    setSaving(true);

    try {
      await onSubmit(result.profile);
    } finally {
      setSaving(false);
    }
  };

  const text = (key: keyof CarForm, label: string) => (
    <TextField
      label={t(label)}
      value={form[key] as string}
      onChange={set(key) as (v: string) => void}
      error={err(key)}
    />
  );

  const number = (key: keyof CarForm, label: string) => (
    <NumberField
      label={t(label)}
      value={form[key] as string}
      onChange={set(key) as (v: string) => void}
      error={err(key)}
    />
  );

  return (
    <div className="p-4 pb-12">
      {text("make", "car.make")}
      {text("model", "car.model")}
      {number("year", "car.year")}
      {text("nickname", "car.nickname")}
      {text("vin", "car.vin")}
      {text("plate", "car.plate")}
      <SelectField
        label={t("car.plate_type")}
        value={form.plate_type}
        options={options("plate_type", LICENSE_PLATE_TYPES)}
        onChange={set("plate_type")}
      />
      <SelectField
        label={t("car.fuel_type")}
        value={form.fuel_type}
        options={options("fuel_type", FUEL_TYPES)}
        onChange={set("fuel_type")}
      />

      <Section title={t("car.section_specification")}>
        {text("color", "car.color")}
        <SelectField
          label={t("car.body_style")}
          value={form.body_style}
          options={options("body_style", BODY_STYLES)}
          onChange={set("body_style")}
        />
        <SelectField
          label={t("car.transmission")}
          value={form.transmission}
          options={options("transmission_type", TRANSMISSION_TYPES)}
          onChange={set("transmission")}
        />
        <SelectField
          label={t("car.drivetrain")}
          value={form.drivetrain}
          options={options("drivetrain", DRIVETRAIN_TYPES)}
          onChange={set("drivetrain")}
        />
        <QuantityField
          label={t("car.tank_capacity")}
          family="volume"
          value={form.tank}
          onChange={set("tank")}
          error={err("tank")}
          unitsShown={PREF_UNITS.volume}
        />
        <QuantityField
          label={t("car.efficiency")}
          family="fuel_efficiency"
          value={form.efficiency}
          onChange={set("efficiency")}
          error={err("efficiency")}
        />
        {number("cylinders", "car.cylinders")}
        <QuantityField
          label={t("car.cylinder_size")}
          family="volume"
          value={form.cylinder_size}
          onChange={set("cylinder_size")}
          error={err("cylinder_size")}
          unitsShown={["cc", "l"]}
        />
        <SelectField
          label={t("car.aspiration")}
          value={form.aspiration}
          options={options("aspiration", ASPIRATION_TYPES)}
          onChange={set("aspiration")}
        />
        {number("horsepower", "car.horsepower")}
        {number("doors", "car.doors")}
        {number("seats", "car.seats")}
      </Section>

      <Section title={t("car.section_tires")}>
        {number("tire_width", "car.tire_width")}
        {number("aspect_ratio", "car.aspect_ratio")}
        {number("rim", "car.rim")}
        {number("load_index", "car.load_index")}
        {text("speed_index", "car.speed_index")}
        <QuantityField
          label={`${t("car.tire_pressure")} ↑`}
          family="pressure"
          value={form.pressure_front}
          onChange={set("pressure_front")}
          error={err("pressure_front")}
        />
        <QuantityField
          label={`${t("car.tire_pressure")} ↓`}
          family="pressure"
          value={form.pressure_rear}
          onChange={set("pressure_rear")}
          error={err("pressure_rear")}
        />
      </Section>

      <Section title={t("car.section_paperwork")}>
        {text("insurance_company", "car.insurance_company")}
        {text("policy_number", "car.policy_number")}
        <DateField
          label={t("car.insurance_expiry")}
          value={form.insurance_expiry}
          onChange={set("insurance_expiry")}
          optional
        />
        {text("registration_number", "car.registration_number")}
        <DateField
          label={t("car.registration_expiry")}
          value={form.registration_expiry}
          onChange={set("registration_expiry")}
          optional
        />
      </Section>

      <Section title={t("car.section_purchase")}>
        <DateField label={t("car.purchase_date")} value={form.purchase_date} onChange={set("purchase_date")} optional />
        <MoneyField
          label={t("car.purchase_price")}
          currency={prefs.currency}
          value={form.purchase_price}
          onChange={set("purchase_price")}
          error={err("purchase_price")}
        />
        <QuantityField
          label={t("car.odometer_at_purchase")}
          family="length"
          value={form.purchase_odometer}
          onChange={set("purchase_odometer")}
          error={err("purchase_odometer")}
          unitsShown={PREF_UNITS.length}
        />
        <SelectField
          label={t("car.purchase_status")}
          value={form.purchase_status}
          options={options("purchase_status", PURCHASE_STATUSES)}
          onChange={set("purchase_status")}
        />
      </Section>

      <button
        type="button"
        className="mt-4 w-full rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        onClick={save}
        disabled={saving}
      >
        {t("common.save")}
      </button>
      {footer}
    </div>
  );
}
