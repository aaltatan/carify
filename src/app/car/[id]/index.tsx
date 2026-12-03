import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, List, Text } from 'react-native-paper';

import { carName } from '@/data/repositories/cars';
import { today } from '@/domain/dates';
import { toSpends, totalsByMonth } from '@/domain/reports';
import { useT } from '@/i18n';
import { useApp, useLoad } from '@/providers/AppProvider';
import { formatDate, formatDistance, money } from '@/ui/format';

const DUE_SHOWN = 5;

export default function CarHome() {
  const { t, language } = useT();

  const router = useRouter();

  const { id } = useLocalSearchParams<{ id: string }>();

  const { prefs } = useApp();

  const data = useLoad(
    async (app) => {
      const now = today();

      const car = await app.cars.get(id);

      const spends = toSpends(await app.records.list(id));

      return {
        car,
        km: await app.records.currentKm(id),
        due: (await app.maintenance.dueList(id, now)).filter((item) => item.status !== 'ok'),
        month: totalsByMonth(spends, Number(now.slice(0, 4)))[Number(now.slice(5, 7)) - 1],
      };
    },
    [id],
  );

  if (!data?.car) {
    return null;
  }

  const go = (path: string) => router.push(`/car/${id}/${path}`);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: carName(data.car.profile) }} />

      <Card style={styles.card}>
        <Card.Content style={styles.row}>
          <View style={styles.grow}>
            <Text variant="labelLarge">{t('home.current_km')}</Text>
            <Text variant="headlineMedium">
              {data.km === null ? t('home.no_km') : formatDistance(data.km, prefs.length, language, t)}
            </Text>
          </View>
          <Button mode="contained-tonal" onPress={() => go('log/reading')}>
            {t('home.update_km')}
          </Button>
        </Card.Content>
      </Card>

      <Card style={styles.card}>
        <Card.Title title={t('home.due_title')} />
        {data.due.length === 0 ? (
          <Card.Content>
            <Text>{t('home.nothing_due')}</Text>
          </Card.Content>
        ) : (
          data.due.slice(0, DUE_SHOWN).map((item) => (
            <List.Item
              key={item.id}
              title={item.name || t(`service_type.${item.service_type}`)}
              description={[
                item.dueKm !== null ? t('maintenance.due_at_km', { km: formatDistance(item.dueKm, prefs.length, language, t) }) : null,
                item.dueDate !== null ? t('maintenance.due_on', { date: formatDate(item.dueDate, language) }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              right={() => (
                <Chip compact style={item.status === 'overdue' ? styles.overdue : styles.soon}>
                  {t(`status.${item.status}`)}
                </Chip>
              )}
              onPress={() => go('maintenance')}
            />
          ))
        )}
        <Card.Actions>
          <Button onPress={() => go('maintenance')}>{t('home.maintenance')}</Button>
        </Card.Actions>
      </Card>

      <Card style={styles.card}>
        <Card.Content>
          <Text variant="labelLarge">{t('home.this_month')}</Text>
          <Text variant="headlineSmall">{money(data.month, prefs.currency, language)}</Text>
        </Card.Content>
        <Card.Actions>
          <Button onPress={() => go('reports')}>{t('home.reports')}</Button>
          <Button onPress={() => go('history')}>{t('home.history')}</Button>
        </Card.Actions>
      </Card>

      <View style={styles.actions}>
        <Button mode="contained" icon="wrench" onPress={() => go('log/service')}>
          {t('home.add_service')}
        </Button>
        <Button mode="contained" icon="gas-station" onPress={() => go('log/fuel')}>
          {t('home.add_fuel')}
        </Button>
        <Button mode="contained" icon="ev-station" onPress={() => go('log/charging')}>
          {t('home.add_charging')}
        </Button>
        <Button mode="contained" icon="cash" onPress={() => go('log/expense')}>
          {t('home.add_expense')}
        </Button>
      </View>

      <Button onPress={() => go('profile')} style={styles.profile}>
        {t('home.profile')}
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  card: { marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  overdue: { backgroundColor: '#F9DEDC' },
  soon: { backgroundColor: '#FFF1C2' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  profile: { marginTop: 16 },
});
