import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, Chip, Text } from 'react-native-paper';

import { toKm } from '@/data/repositories/records';
import { averageFuelEfficiency } from '@/domain/records';
import {
  costPerKm,
  distanceDriven,
  toSpends,
  totalsByCategory,
  totalsByMonth,
  totalsByServiceType,
  totalsByYear,
} from '@/domain/reports';
import type { FuelLog } from '@/domain/schemas';
import { labelKey, units } from '@/domain/units';
import { useT } from '@/i18n';
import { useApp, useLoad } from '@/providers/AppProvider';
import { BarList } from '@/ui/BarList';
import { formatQuantity, money } from '@/ui/format';

export default function Reports() {
  const { t, language } = useT();

  const { id } = useLocalSearchParams<{ id: string }>();

  const { prefs } = useApp();

  const [year, setYear] = useState(new Date().getFullYear());

  const records = useLoad((app) => app.records.list(id), [id]);

  if (records === undefined) {
    return null;
  }

  const from = `${year}-01-01`;

  const to = `${year}-12-31`;

  const spends = toSpends(records);

  const inYear = spends.filter((s) => s.date >= from && s.date <= to);

  const total = inYear.reduce((sum, s) => sum + s.amount_minor, 0);

  const years = [...new Set([year, new Date().getFullYear(), ...Object.keys(totalsByYear(spends)).map(Number)])].sort();

  const readings = records.flatMap((r) =>
    'odometer' in r.data && r.data.odometer
      ? [{ date: r.date, km: toKm({ date: r.date, odometer_value: r.data.odometer.value, odometer_unit: r.data.odometer.unit }) }]
      : [],
  );

  const perKm = costPerKm(inYear, distanceDriven(readings, from, to));

  const fuel = records.filter((r) => r.kind === 'fuel' && r.date >= from && r.date <= to).map((r) => r.data as FuelLog);

  const efficiency = averageFuelEfficiency(fuel, prefs.fuel_efficiency);

  const show = (minor: number) => money(minor, prefs.currency, language);

  const bars = (totals: Partial<Record<string, number>>, group: string) =>
    Object.entries(totals)
      .filter(([, v]) => (v ?? 0) > 0)
      .sort(([, a], [, b]) => (b ?? 0) - (a ?? 0))
      .map(([key, value]) => ({ key, label: t(`${group}.${key}`), value: value ?? 0, display: show(value ?? 0) }));

  const monthName = (m: number) => new Intl.DateTimeFormat(language, { month: 'short' }).format(new Date(year, m, 1));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: t('reports.title') }} />

      <View style={styles.years}>
        {years.map((y) => (
          <Chip key={y} selected={y === year} onPress={() => setYear(y)}>
            {String(y)}
          </Chip>
        ))}
      </View>

      <Card style={styles.card}>
        <Card.Content>
          <Text variant="labelLarge">{t('reports.total')}</Text>
          <Text variant="headlineMedium">{show(total)}</Text>
          {perKm !== null && (
            <>
              <Text variant="labelLarge" style={styles.gap}>
                {t('reports.cost_per_km', { unit: t(labelKey('length', prefs.length)) })}
              </Text>
              <Text variant="titleLarge">{show(Math.round(perKm * units.convert(1, 'length', prefs.length, 'km')))}</Text>
            </>
          )}
          {efficiency !== null && (
            <>
              <Text variant="labelLarge" style={styles.gap}>
                {t('reports.avg_efficiency')}
              </Text>
              <Text variant="titleLarge">{formatQuantity(efficiency, 'fuel_efficiency', language, t)}</Text>
            </>
          )}
        </Card.Content>
      </Card>

      {total === 0 ? (
        <Text style={styles.gap}>{t('reports.no_data')}</Text>
      ) : (
        <>
          <Card style={styles.card}>
            <Card.Title title={t('reports.by_month')} />
            <Card.Content>
              <BarList
                bars={totalsByMonth(inYear, year)
                  .map((value, m) => ({ key: String(m), label: monthName(m), value, display: show(value) }))
                  .filter((b) => b.value > 0)}
              />
            </Card.Content>
          </Card>
          <Card style={styles.card}>
            <Card.Title title={t('reports.by_category')} />
            <Card.Content>
              <BarList bars={bars(totalsByCategory(inYear), 'expense_category')} />
            </Card.Content>
          </Card>
          <Card style={styles.card}>
            <Card.Title title={t('reports.by_service')} />
            <Card.Content>
              <BarList bars={bars(totalsByServiceType(inYear), 'service_type')} />
            </Card.Content>
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  card: { marginBottom: 12 },
  gap: { marginTop: 12 },
});
