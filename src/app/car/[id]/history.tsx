import { Stack, useLocalSearchParams } from 'expo-router';
import { Alert, FlatList, StyleSheet } from 'react-native';
import { IconButton, List, Text } from 'react-native-paper';

import type { StoredRecord } from '@/data/repositories/records';
import { toKm } from '@/data/repositories/records';
import { toSpends } from '@/domain/reports';
import { useT } from '@/i18n';
import { useApp, useLoad } from '@/providers/AppProvider';
import { formatDate, formatDistance, money } from '@/ui/format';

function titleOf(record: StoredRecord, t: (key: string) => string): string {
  switch (record.kind) {
    case 'service':
      return t(`service_type.${record.data.service_type}`);
    case 'expense':
      return t(`expense_category.${record.data.category}`);
    case 'fuel':
      return t('expense_category.fuel');
    case 'charging':
      return t('expense_category.charging');
    default:
      return t('log.reading_title');
  }
}

/** Every entry of the car, newest first; deleting is a soft delete, so a later sync can carry it. */
export default function History() {
  const { t, language } = useT();

  const { id } = useLocalSearchParams<{ id: string }>();

  const { records, prefs, afterWrite } = useApp();

  const list = useLoad((app) => app.records.list(id), [id]);

  if (list === undefined) {
    return null;
  }

  const confirmDelete = (record: StoredRecord) =>
    Alert.alert(titleOf(record, t), formatDate(record.date, language), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          records
            .softDelete(record.id)
            .then(afterWrite)
            .catch((error) => console.warn('entry not deleted', error));
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: t('home.history') }} />
      <FlatList
        data={list}
        keyExtractor={(record) => record.id}
        contentContainerStyle={styles.content}
        ListEmptyComponent={<Text>{t('reports.no_data')}</Text>}
        renderItem={({ item }) => {
          const spend = toSpends([item])[0];

          const odometer = 'odometer' in item.data ? item.data.odometer : undefined;

          return (
            <List.Item
              title={titleOf(item, t)}
              description={[
                formatDate(item.date, language),
                odometer
                  ? formatDistance(toKm({ date: item.date, odometer_value: odometer.value, odometer_unit: odometer.unit }), prefs.length, language, t)
                  : null,
                spend ? money(spend.amount_minor, prefs.currency, language) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              right={() => <IconButton icon="delete-outline" accessibilityLabel={t('common.delete')} onPress={() => confirmDelete(item)} />}
            />
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({ content: { padding: 16 } });
