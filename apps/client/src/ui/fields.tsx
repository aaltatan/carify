import { type ReactNode, useId } from "react";
import { useT } from "../i18n";
import { type FamilyId, labelKey, units } from "../domain/units";
import { Icon } from "./Icon";

type Base = { label: string; error?: string };

const labelText = "mb-1.5 block text-sm font-medium";

const errorText = "mt-1 block text-sm text-danger";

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
    <label className="mb-4 block">
      <span className={labelText}>{label}</span>

      <Control
        className={`field ${multiline ? "min-h-24 py-2" : ""} ${numeric ? "num" : ""}`}
        dir="auto"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={numeric ? "decimal" : undefined}
        aria-invalid={error !== undefined}
        disabled={disabled}
      />

      {error !== undefined && <span className={errorText}>{error}</span>}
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
    <label className="mb-4 block">
      <span className={labelText}>{label}</span>

      <select className="field" dir="auto" value={value} onChange={(e) => onChange(e.target.value as V)}>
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

/** A number plus a unit picker limited to the family's units from the units registry; one unit shows as text. */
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

  const id = useId();

  const options = (unitsShown ?? units.family(family).units)
    .filter((u) => units.has(family, u))
    .map((u) => ({ value: u, label: t(labelKey(family, u)) }));

  return (
    <div className="mb-4">
      <label htmlFor={id} className={labelText}>
        {label}
      </label>

      <div className="flex gap-2">
        <input
          id={id}
          className="field num min-w-0 flex-1"
          dir="auto"
          value={value.text}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          inputMode="decimal"
          aria-invalid={error !== undefined}
        />

        {options.length > 1 ? (
          <select
            className="field w-auto min-w-20"
            aria-label={`${label}: ${t("settings.units")}`}
            value={value.unit}
            onChange={(e) => onChange({ ...value, unit: e.target.value })}
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="flex min-w-12 items-center text-muted">{options[0]?.label}</span>
        )}
      </div>

      {error !== undefined && <span className={errorText}>{error}</span>}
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

  const id = useId();

  return (
    <div className="mb-4">
      <label htmlFor={id} className={labelText}>
        {label}
      </label>

      <div className="flex gap-2">
        <input id={id} type="date" className="field num min-w-0 flex-1" value={value} onChange={(e) => onChange(e.target.value)} />

        {optional && value !== "" && (
          <button type="button" className="icon-btn" aria-label={`${label}: ${t("common.clear")}`} onClick={() => onChange("")}>
            <Icon name="close" />
          </button>
        )}
      </div>
    </div>
  );
}

/** A local time of day, 'HH:mm'. */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="mb-4 block">
      <span className={labelText}>{label}</span>

      <input type="time" className="field num" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />

      <span>{label}</span>
    </label>
  );
}

/** A titled group that opens in place; closed until the user (or a validation error) opens it. */
export function Disclosure({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group card my-3" open={open}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">
        {title}

        <Icon name="down" className="size-5 text-muted transition-transform group-open:rotate-180" />
      </summary>

      <div className="px-4 pb-1">{children}</div>
    </details>
  );
}

/** After a failed save: opens the group holding the first invalid field and moves focus there. */
export function focusFirstError() {
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLElement>('[aria-invalid="true"]');

    field?.closest("details")?.setAttribute("open", "");

    field?.focus();
  });
}

/** The form's main action, kept in reach at the bottom of the screen while the form scrolls. */
export function SaveBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-canvas px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {children}
    </div>
  );
}
