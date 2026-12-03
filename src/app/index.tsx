import { Stack, useRouter } from 'expo-router';
import { useT } from '@/i18n';
import { FlatList, StyleSheet, View } from 'react-native';
import { useState } from 'react';
import { Button, Card, Chip, FAB, List, Text } from 'react-native-paper';

import { carName } from '../data/repositories/cars';
import { today } from '../domain/dates';
import { useApp, useLoad } from '../providers/AppProvider';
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

  const [showArchived, setShowArchived] = useState(false);

  const { cars, afterWrite } = useApp();

  const archived = useLoad(async (app) =>
    (await app.cars.list({ includeArchived: true })).filter((car) => car.archived_at !== null),
  );

  if (garage === undefined || prefs === undefined || archived === undefined) {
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
      {archived.length > 0 && (
        <View style={styles.archived}>
          <Button onPress={() => setShowArchived(!showArchived)}>{t('garage.archived')}</Button>
          {showArchived &&
            archived.map((car) => (
              <List.Item
                key={car.id}
                title={carName(car.profile)}
                right={() => (
                  <Button
                    onPress={async () => {
                      await cars.unarchive(car.id);

                      await afterWrite();
                    }}
                  >
                    {t('garage.restore')}
                  </Button>
                )}
              />
            ))}
        </View>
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
  archived: { paddingHorizontal: 16, paddingBottom: 88 },
  fab: { position: 'absolute', end: 16, bottom: 16 },
});
