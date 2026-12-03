import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, StyleSheet } from 'react-native';
import { Button } from 'react-native-paper';

import { useT } from '@/i18n';
import { useApp, useLoad } from '@/providers/AppProvider';
import { CarFormView } from '@/ui/CarFormView';

export default function CarProfile() {
  const { t } = useT();

  const router = useRouter();

  const { id } = useLocalSearchParams<{ id: string }>();

  const { cars, afterWrite } = useApp();

  const car = useLoad((app) => app.cars.get(id), [id]);

  if (!car) {
    return null;
  }

  // Archiving hides the car and its history from the garage, so it asks first; it can be restored there.
  const confirmArchive = () =>
    Alert.alert(t('car.archive'), t('car.archive_confirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('car.archive'),
        style: 'destructive',
        onPress: async () => {
          await cars.archive(id);

          await afterWrite();

          router.replace('/');
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: t('car.profile_title') }} />
      <CarFormView
        key={car.updated_at}
        initial={car.profile}
        onSubmit={async (profile) => {
          await cars.update(id, profile);

          await afterWrite();

          router.back();
        }}
        footer={
          <Button mode="text" textColor="#B3261E" style={styles.archive} onPress={confirmArchive}>
            {t('car.archive')}
          </Button>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({ archive: { marginTop: 24 } });
