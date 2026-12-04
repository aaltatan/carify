import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { exportBackup } from "./backup";
import type { Db } from "./db";

const FILTERS = [{ name: "Carify backup", extensions: ["json"] }];

/** Asks where to save, then writes the backup. False if the user cancelled. */
export async function saveBackupFile(db: Db): Promise<boolean> {
  // Local YYYY-MM-DD (Swedish date format); toISOString is UTC, a day off around midnight here.
  const day = new Date().toLocaleDateString("sv");

  const path = await save({ defaultPath: `carify-backup-${day}.json`, filters: FILTERS });

  if (!path) {
    return false;
  }

  await writeTextFile(path, JSON.stringify(await exportBackup(db)));

  return true;
}

/** Asks for a backup file and returns its parsed JSON, unvalidated (importBackup validates); null if cancelled. */
export async function openBackupFile(): Promise<unknown | null> {
  const path = await open({ multiple: false, directory: false, filters: FILTERS });

  if (!path) {
    return null;
  }

  // Unreadable JSON is passed on as a string, which importBackup rejects as a BackupError.
  const text = await readTextFile(path);

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
