import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { MD3LightTheme, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { nowLocal } from '../domain/dates';
import '../i18n';
import { AppProvider, useApp } from '../providers/AppProvider';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Recomputes reminders on start and whenever the app comes back to the foreground. */
function Reminders() {
  const { notifications } = useApp();

  useEffect(() => {
    notifications
      .setup()
      .then(() => notifications.reconcile(nowLocal()))
      .catch((error) => console.warn('reminders not set up', error));

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        notifications.reconcile(nowLocal()).catch((error) => console.warn('reminders not updated', error));
      }
    });

    return () => subscription.remove();
  }, [notifications]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PaperProvider theme={MD3LightTheme}>
        <AppProvider>
          <Reminders />
          <Stack />
        </AppProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}
