import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { today } from '../domain/dates';
import { BackupError, exportBackup } from './backup';
import type { Db } from './db';

/** Writes the backup to a cache file and opens the share sheet (save to Drive, send to yourself...). */
export async function shareBackup(db: Db): Promise<void> {
  const file = new File(Paths.cache, `carify-backup-${today()}.json`);

  if (file.exists) {
    file.delete();
  }

  file.create();

  await file.write(JSON.stringify(await exportBackup(db)));

  await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Carify backup' });
}

/** Lets the user pick a file and returns its parsed JSON, or null when they cancel. */
export async function pickBackupFile(): Promise<unknown | null> {
  const result = await getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });

  if (result.canceled) {
    return null;
  }

  const text = await new File(result.assets[0].uri).text();

  try {
    return JSON.parse(text);
  } catch {
    throw new BackupError('the file is not JSON');
  }
}
