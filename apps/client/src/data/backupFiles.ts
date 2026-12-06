import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { exportBackup } from "./backup";
import type { Db } from "./db";

const FILTERS = [{ name: "Carify backup", extensions: ["json"] }];

/** Local YYYY-MM-DD (Swedish date format); toISOString is UTC, a day off around midnight here. */
export const fileDay = () => new Date().toLocaleDateString("sv");

/** Asks where to save, then writes the text made by `make`. False if the user cancelled. */
export async function saveTextFile(
  defaultPath: string,
  filters: { name: string; extensions: string[] }[],
  make: () => Promise<string> | string,
): Promise<boolean> {
  const path = await save({ defaultPath, filters });

  if (!path) {
    return false;
  }

  await writeTextFile(path, await make());

  return true;
}

/** Asks where to save, then writes the backup. False if the user cancelled. */
export async function saveBackupFile(db: Db): Promise<boolean> {
  return saveTextFile(`carify-backup-${fileDay()}.json`, FILTERS, async () => JSON.stringify(await exportBackup(db)));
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
