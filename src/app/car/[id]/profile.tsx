import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useT } from '@/i18n';
import { StyleSheet } from 'react-native';
import { Button } from 'react-native-paper';

import { useApp, useLoad } from '../../../providers/AppProvider';
import { CarFormView } from '../../../ui/CarFormView';

export default function CarProfile() {
  const { t } = useT();

  const router = useRouter();

  const { id } = useLocalSearchParams<{ id: string }>();

  const { cars, afterWrite } = useApp();

  const car = useLoad((app) => app.cars.get(id), [id]);

  if (!car) {
    return null;
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: t('car.profile_title'),
          headerRight: () => (
            <Button
              onPress={async () => {
                await cars.archive(id);

                await afterWrite();

                router.replace('/');
              }}
              style={styles.archive}
            >
              {t('car.archive')}
            </Button>
          ),
        }}
      />
      <CarFormView
        key={car.updated_at}
        initial={car.profile}
        onSubmit={async (profile) => {
          await cars.update(id, profile);

          await afterWrite();

          router.back();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({ archive: { marginEnd: -8 } });
