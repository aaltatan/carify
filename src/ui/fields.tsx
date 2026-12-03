import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useT } from '@/i18n';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Dialog, HelperText, Portal, RadioButton, TextInput } from 'react-native-paper';

import { today } from '../domain/dates';
import { type FamilyId, labelKey, units } from '../domain/units';
import { formatDate } from './format';

type Base = { label: string; error?: string };

export function TextField({
  label,
  value,
  onChange,
  error,
  multiline,
  numeric,
}: Base & { value: string; onChange: (v: string) => void; multiline?: boolean; numeric?: boolean }) {
  return (
    <View style={styles.field}>
      <TextInput
        mode="outlined"
        label={label}
        value={value}
        onChangeText={onChange}
        error={error !== undefined}
        multiline={multiline}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        accessibilityLabel={label}
      />
      {error !== undefined && <HelperText type="error">{error}</HelperText>}
    </View>
  );
}

/** Text the user types, parsed later with parseLocaleNumber so Arabic digits work. */
export const NumberField = (props: Base & { value: string; onChange: (v: string) => void }) => (
  <TextField {...props} numeric />
);

export function MoneyField({ currency, ...props }: Base & { value: string; onChange: (v: string) => void; currency: string }) {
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
  const [open, setOpen] = useState(false);

  const current = options.find((o) => o.value === value)?.label ?? value;

  // A dialog, not a Menu: it needs no anchor measurement and scrolls for long lists.
  return (
    <View style={styles.field}>
      <Button mode="outlined" onPress={() => setOpen(true)} accessibilityLabel={label} contentStyle={styles.select}>
        {`${label}: ${current}`}
      </Button>
      <Portal>
        <Dialog visible={open} onDismiss={() => setOpen(false)}>
          <Dialog.Title>{label}</Dialog.Title>
          <Dialog.ScrollArea style={styles.scroll}>
            <ScrollView>
              <RadioButton.Group
                value={value}
                onValueChange={(v) => {
                  onChange(v as V);

                  setOpen(false);
                }}
              >
                {options.map((o) => (
                  <RadioButton.Item key={o.value} label={o.label} value={o.value} />
                ))}
              </RadioButton.Group>
            </ScrollView>
          </Dialog.ScrollArea>
        </Dialog>
      </Portal>
    </View>
  );
}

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
    <View style={styles.row}>
      <View style={styles.grow}>
        <NumberField label={label} value={value.text} onChange={(text) => onChange({ ...value, text })} error={error} />
      </View>
      <SelectField
        label={t('settings.units')}
        value={value.unit}
        options={options}
        onChange={(unit) => onChange({ ...value, unit })}
      />
    </View>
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
  const { t, language } = useT();

  const open = () => {
    const [y, m, d] = (value || today()).split('-').map(Number);

    DateTimePickerAndroid.open({
      value: new Date(y, m - 1, d),
      mode: 'date',
      onChange: (event, date) => {
        if (event.type === 'set' && date) {
          onChange(today(date));
        }
      },
    });
  };

  return (
    <View style={[styles.field, styles.row]}>
      <Button mode="outlined" onPress={open} accessibilityLabel={label} style={styles.grow}>
        {`${label}: ${value ? formatDate(value, language) : t('common.none')}`}
      </Button>
      {optional && value !== '' && <Button onPress={() => onChange('')}>{t('common.delete')}</Button>}
    </View>
  );
}


const styles = StyleSheet.create({
  field: { marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  grow: { flex: 1 },
  select: { justifyContent: 'flex-start' },
  scroll: { maxHeight: 420, paddingHorizontal: 0 },
});
