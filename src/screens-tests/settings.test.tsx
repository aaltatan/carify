import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { pickBackupFile } from '../data/backupFiles';
import { CarRepository } from '../data/repositories/cars';
import { SettingsRepository } from '../data/repositories/settings';
import { renderWithApp, testDb } from '../test/render';
import Settings from '../app/settings';

jest.mock('../data/backupFiles', () => ({ pickBackupFile: jest.fn(), shareBackup: jest.fn() }));

test('choosing miles persists the length unit', async () => {
  const db = await testDb();

  await renderWithApp(<Settings />, db);

  await fireEvent.press(await screen.findByText('Distance: km'));

  await fireEvent.press(await screen.findByText('mi'));

  await waitFor(async () => expect(await new SettingsRepository(db).get('unit.length', 'km')).toBe('mi'));

  expect(await screen.findByText('Distance: mi')).toBeTruthy();
});

test('an unknown currency is refused', async () => {
  const db = await testDb();

  await renderWithApp(<Settings />, db);

  await fireEvent.changeText(await screen.findByLabelText('Currency'), 'ZZZZ');

  await fireEvent.press(screen.getByText('Save'));

  expect(await screen.findByText('Unknown currency code')).toBeTruthy();

  expect(await new SettingsRepository(db).get('currency', 'USD')).toBe('USD');
});

test('a corrupt backup is refused and nothing changes', async () => {
  const db = await testDb();

  await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  (pickBackupFile as jest.Mock).mockResolvedValue({ app: 'carify', version: 1, tables: { cars: [{ id: 1 }] } });

  await renderWithApp(<Settings />, db);

  await fireEvent.press(await screen.findByText('Import backup'));

  expect(await screen.findByText(/not a valid Carify backup/)).toBeTruthy();

  expect(await new CarRepository(db).list()).toHaveLength(1);
});
