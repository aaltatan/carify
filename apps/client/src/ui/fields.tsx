import { useT } from "../i18n";
import { type FamilyId, labelKey, units } from "../domain/units";

type Base = { label: string; error?: string };

const box =
  "w-full rounded-md border border-neutral-400 bg-transparent px-3 py-2 text-start aria-[invalid=true]:border-red-600";

export function TextField({
  label,
  value,
  onChange,
  error,
  multiline,
  numeric,
  disabled,
}: Base & {
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  numeric?: boolean;
  disabled?: boolean;
}) {
  const Control = multiline ? "textarea" : "input";

  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-sm">{label}</span>

      <Control
        className={box}
        dir="auto"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={numeric ? "decimal" : undefined}
        aria-invalid={error !== undefined}
        disabled={disabled}
      />

      {error !== undefined && <span className="block text-sm text-red-600">{error}</span>}
    </label>
  );
}

/** Text the user types, parsed later with parseLocaleNumber so Arabic digits work. */
export const NumberField = (props: Base & { value: string; onChange: (v: string) => void }) => (
  <TextField {...props} numeric />
);

export function MoneyField({
  currency,
  ...props
}: Base & { value: string; onChange: (v: string) => void; currency: string }) {
  return <TextField {...props} label={`${props.label} (${currency})`} numeric />;
}

export type Option<V extends string> = { value: V; label: string };

export function SelectField<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: readonly Option<V>[];
  onChange: (v: V) => void;
}) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-sm">{label}</span>

      <select className={box} dir="auto" value={value} onChange={(e) => onChange(e.target.value as V)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A number typed with its unit. */
export type QuantityInput = { text: string; unit: string };

/** A number plus a unit picker limited to the family's units from the units registry. */
export function QuantityField({
  label,
  family,
  value,
  onChange,
  error,
  unitsShown,
}: Base & {
  family: FamilyId;
  value: QuantityInput;
  onChange: (v: QuantityInput) => void;
  unitsShown?: readonly string[];
}) {
  const { t } = useT();

  const options = (unitsShown ?? units.family(family).units)
    .filter((u) => units.has(family, u))
    .map((u) => ({ value: u, label: t(labelKey(family, u)) }));

  return (
    <div className="flex items-start gap-2">
      <div className="grow">
        <NumberField label={label} value={value.text} onChange={(text) => onChange({ ...value, text })} error={error} />
      </div>

      <SelectField
        label={t("settings.units")}
        value={value.unit}
        options={options}
        onChange={(unit) => onChange({ ...value, unit })}
      />
    </div>
  );
}

export function DateField({
  label,
  value,
  onChange,
  optional,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
}) {
  const { t } = useT();

  return (
    <div className="mb-3 flex items-end gap-2">
      <label className="grow">
        <span className="mb-1 block text-sm">{label}</span>

        <input type="date" className={box} dir="auto" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>

      {optional && value !== "" && (
        <button type="button" className="px-3 py-2" onClick={() => onChange("")}>
          {t("common.delete")}
        </button>
      )}
    </div>
  );
}
