import { Stack, useRouter } from 'expo-router';
import { useT } from '@/i18n';

import { useApp } from '../../providers/AppProvider';
import { CarFormView } from '../../ui/CarFormView';

export default function NewCar() {
  const { t } = useT();

  const router = useRouter();

  const { cars, prefs, afterWrite } = useApp();

  return (
    <>
      <Stack.Screen options={{ title: t('car.new_title') }} />
      <CarFormView
        onSubmit={async (profile) => {
          const car = await cars.create(profile, { soonKm: prefs.soon_km, soonDays: prefs.soon_days });

          await afterWrite();

          router.replace(`/car/${car.id}`);
        }}
      />
    </>
  );
}
