import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Divider, HelperText, List, Switch, Text } from 'react-native-paper';

import type { DueItem } from '@/data/repositories/maintenance';
import { today } from '@/domain/dates';
import { SERVICE_TYPES, type ServiceType } from '@/domain/enums';
import { parseLocaleNumber } from '@/domain/numbers';
import { labelKey, units } from '@/domain/units';
import { useT } from '@/i18n';
import { useApp, useLoad } from '@/providers/AppProvider';
import { NumberField, SelectField, TextField } from '@/ui/fields';
import { formatDate, formatDistance, money } from '@/ui/format';

type IntervalText = { distance: string; months: string; soonDistance: string; soonDays: string };

/** Distances are stored in km and edited in the user's length unit. */
function useDistance() {
  const { prefs } = useApp();

  return {
    show: (km: number | null) =>
      km === null ? '' : String(Math.round(units.convert(km, 'length', 'km', prefs.length))),
    store: (value: number | null) =>
      value === null ? null : Math.round(units.convert(value, 'length', prefs.length, 'km')),
  };
}

function IntervalFields({ value, onChange }: { value: IntervalText; onChange: (v: IntervalText) => void }) {
  const { t } = useT();

  const { prefs } = useApp();

  const unit = t(labelKey('length', prefs.length));

  const set = (key: keyof IntervalText) => (text: string) => onChange({ ...value, [key]: text });

  return (
    <>
      <NumberField label={`${t('maintenance.interval_distance')} (${unit})`} value={value.distance} onChange={set('distance')} />
      <NumberField label={t('maintenance.interval_months')} value={value.months} onChange={set('months')} />
      <NumberField label={`${t('maintenance.soon_distance')} (${unit})`} value={value.soonDistance} onChange={set('soonDistance')} />
      <NumberField label={t('maintenance.soon_days')} value={value.soonDays} onChange={set('soonDays')} />
    </>
  );
}

function parseIntervals(text: IntervalText, store: (v: number | null) => number | null) {
  const n = (s: string) => (s.trim() === '' ? null : parseLocaleNumber(s));

  const values = [n(text.distance), n(text.months), n(text.soonDistance), n(text.soonDays)];

  if (values.some((v, i) => v === null && Object.values(text)[i].trim() !== '')) {
    return null;
  }

  // 0 (or 0.3 months, which rounds to 0) is a typo, not a missing interval: say "not valid".
  if (values.some((v) => v !== null && Math.round(v) < 1)) {
    return null;
  }

  const [distance, months, soonDistance, soonDays] = values;

  return {
    interval_km: store(distance),
    interval_months: months === null ? null : Math.round(months),
    ...(soonDistance !== null && { soon_km: store(soonDistance)! }),
    ...(soonDays !== null && { soon_days: Math.round(soonDays) }),
  };
}

function ItemEditor({ item }: { item: DueItem }) {
  const { t, language } = useT();

  const { maintenance, prefs, afterWrite } = useApp();

  const distance = useDistance();

  const [text, setText] = useState<IntervalText>({
    distance: distance.show(item.interval_km),
    months: item.interval_months === null ? '' : String(item.interval_months),
    soonDistance: distance.show(item.soon_km),
    soonDays: String(item.soon_days),
  });

  const [enabled, setEnabled] = useState(item.enabled);

  const [error, setError] = useState<string>();

  const history = useLoad((app) => app.maintenance.historyFor(item.id), [item.id]);

  const save = async () => {
    const patch = parseIntervals(text, distance.store);

    if (patch === null) {
      setError(t('common.invalid'));

      return;
    }

    try {
      await maintenance.update(item.id, { ...patch, enabled });

      setError(undefined);

      await afterWrite();
    } catch {
      setError(t('maintenance.interval_required'));
    }
  };

  return (
    <View style={styles.editor}>
      <IntervalFields value={text} onChange={setText} />
      <List.Item title={t('maintenance.enabled')} right={() => <Switch value={enabled} onValueChange={setEnabled} />} />
      {error !== undefined && <HelperText type="error">{error}</HelperText>}
      <Button mode="contained" onPress={save}>
        {t('common.save')}
      </Button>
      <List.Subheader>{t('maintenance.history')}</List.Subheader>
      {history?.length === 0 && <Text>{t('maintenance.no_history')}</Text>}
      {history?.map((h) => (
        <List.Item
          key={h.id}
          title={formatDate(h.date, language)}
          description={[
            h.km === null ? null : formatDistance(h.km, prefs.length, language, t),
            h.cost_minor === null ? null : money(h.cost_minor, prefs.currency, language),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      ))}
    </View>
  );
}

function AddItem({ carId }: { carId: string }) {
  const { t } = useT();

  const { maintenance, prefs, afterWrite } = useApp();

  const distance = useDistance();

  const [type, setType] = useState<ServiceType>('other');

  const [name, setName] = useState('');

  const [text, setText] = useState<IntervalText>({
    distance: '',
    months: '',
    soonDistance: distance.show(prefs.soon_km),
    soonDays: String(prefs.soon_days),
  });

  const [error, setError] = useState<string>();

  const add = async () => {
    const patch = parseIntervals(text, distance.store);

    if (patch === null) {
      setError(t('common.invalid'));

      return;
    }

    try {
      await maintenance.add(carId, { service_type: type, name: name.trim() || undefined, ...patch });

      setName('');

      setText({ ...text, distance: '', months: '' });

      setError(undefined);

      await afterWrite();
    } catch {
      setError(t('maintenance.interval_required'));
    }
  };

  return (
    <Card style={styles.card}>
      <Card.Title title={t('maintenance.add_item')} />
      <Card.Content>
        <SelectField
          label={t('log.service_type')}
          value={type}
          options={SERVICE_TYPES.map((v) => ({ value: v, label: t(`service_type.${v}`) }))}
          onChange={setType}
        />
        <TextField label={t('maintenance.name')} value={name} onChange={setName} />
        <IntervalFields value={text} onChange={setText} />
        {error !== undefined && <HelperText type="error">{error}</HelperText>}
      </Card.Content>
      <Card.Actions>
        <Button onPress={add}>{t('common.add')}</Button>
      </Card.Actions>
    </Card>
  );
}

export default function Maintenance() {
  const { t, language } = useT();

  const { id } = useLocalSearchParams<{ id: string }>();

  const { prefs } = useApp();

  const [open, setOpen] = useState<string | null>(null);

  // Disabled items are listed too, so they can be turned back on.
  const items = useLoad(
    async (app) => {
      const due = await app.maintenance.dueList(id, today());

      const all = await app.maintenance.list(id);

      const off = all
        .filter((item) => !item.enabled)
        .map((item) => ({ ...item, status: 'ok' as const, dueKm: null, dueDate: null }));

      return [...due, ...off];
    },
    [id],
  );

  if (items === undefined) {
    return null;
  }

  const every = (item: DueItem) =>
    [
      item.interval_km === null ? null : formatDistance(item.interval_km, prefs.length, language, t),
      item.interval_months === null ? null : `${item.interval_months} ${t('maintenance.months')}`,
    ]
      .filter(Boolean)
      .join(' / ');

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('maintenance.title') }} />
      {items.map((item) => (
        <View key={item.id}>
          <List.Item
            title={item.name || t(`service_type.${item.service_type}`)}
            description={every(item)}
            onPress={() => setOpen(open === item.id ? null : item.id)}
            right={() =>
              item.enabled ? (
                <Chip compact style={item.status === 'overdue' ? styles.overdue : item.status === 'soon' ? styles.soon : undefined}>
                  {t(`status.${item.status}`)}
                </Chip>
              ) : null
            }
          />
          {open === item.id && <ItemEditor item={item} />}
          <Divider />
        </View>
      ))}
      <AddItem carId={id} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  editor: { paddingHorizontal: 8, paddingBottom: 16 },
  card: { marginTop: 16 },
  overdue: { backgroundColor: '#F9DEDC' },
  soon: { backgroundColor: '#FFF1C2' },
});
