import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { PaperProvider } from 'react-native-paper';

import type { Db } from '../data/db';
import { migrate } from '../data/migrations';
import { openTestDb } from '../data/testDb';
import { initI18n } from '../i18n';
import { AppProvider } from '../providers/AppProvider';

export async function testDb(): Promise<Db> {
  const db = await openTestDb();

  await migrate(db);

  return db;
}

export async function renderWithApp(ui: ReactElement, db: Db) {
  await initI18n('en');

  return await render(
    <PaperProvider>
      <AppProvider db={db}>{ui}</AppProvider>
    </PaperProvider>,
  );
}
