import { Stack, useRouter } from 'expo-router';
import { useT } from '@/i18n';
import { FlatList, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, FAB, Text } from 'react-native-paper';

import { carName } from '../data/repositories/cars';
import { today } from '../domain/dates';
import { useLoad } from '../providers/AppProvider';
import { formatDistance } from '../ui/format';

export default function Garage() {
  const { t, language } = useT();

  const router = useRouter();

  const garage = useLoad(async ({ cars, records, maintenance }) => {
    const list = await cars.list();

    return Promise.all(
      list.map(async (car) => ({
        id: car.id,
        name: carName(car.profile),
        km: await records.currentKm(car.id),
        due: (await maintenance.dueList(car.id, today())).filter((item) => item.status !== 'ok').length,
      })),
    );
  });

  const prefs = useLoad(async (app) => app.prefs);

  if (garage === undefined || prefs === undefined) {
    return null;
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: t('garage.title'),
          headerRight: () => <Button onPress={() => router.push('/settings')}>{t('garage.settings')}</Button>,
        }}
      />
      {garage.length === 0 ? (
        <Text style={styles.empty} variant="bodyLarge">
          {t('garage.empty')}
        </Text>
      ) : (
        <FlatList
          data={garage}
          keyExtractor={(car) => car.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Card style={styles.card} onPress={() => router.push(`/car/${item.id}`)}>
              <Card.Title
                title={item.name}
                subtitle={item.km === null ? t('home.no_km') : formatDistance(item.km, prefs.length, language, t)}
              />
              <Card.Content>
                <Chip icon={item.due > 0 ? 'wrench' : 'check'} compact style={styles.chip}>
                  {item.due > 0 ? t('garage.due_count', { count: item.due }) : t('garage.all_good')}
                </Chip>
              </Card.Content>
            </Card>
          )}
        />
      )}
      <FAB icon="plus" label={t('garage.add_car')} style={styles.fab} onPress={() => router.push('/car/new')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: 16, paddingBottom: 96 },
  card: { marginBottom: 12 },
  chip: { alignSelf: 'flex-start' },
  empty: { padding: 24, textAlign: 'center' },
  fab: { position: 'absolute', end: 16, bottom: 16 },
});
