import { getLocales } from 'expo-localization';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useT } from '@/i18n';

import type { Db } from '../data/db';
import { migrate } from '../data/migrations';
import { CarRepository } from '../data/repositories/cars';
import { MaintenanceRepository } from '../data/repositories/maintenance';
import { RecordRepository } from '../data/repositories/records';
import { type SettingKey, SettingsRepository } from '../data/repositories/settings';
import { nowLocal } from '../domain/dates';
import { applyLanguage, initI18n, type Language, pickLanguage, setDirection } from '../i18n';
import { NotificationService } from '../notifications/service';
import { DEFAULT_PREFS, type Prefs } from './prefs';

type App = {
  db: Db;
  cars: CarRepository;
  records: RecordRepository;
  maintenance: MaintenanceRepository;
  settings: SettingsRepository;
  notifications: NotificationService;
  prefs: Prefs;
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void>;
  /** Bumps after every write, so screens reload what they show. */
  version: number;
  /** Call after saving anything: reloads screens and recomputes reminders in the background. */
  afterWrite(): Promise<void>;
  /** Rereads every preference from the database, after a backup import replaced them. */
  reloadPrefs(): Promise<void>;
};

const AppContext = createContext<App | null>(null);

const SETTING_OF: Record<keyof Prefs, SettingKey> = {
  language: 'language',
  currency: 'currency',
  length: 'unit.length',
  volume: 'unit.volume',
  pressure: 'unit.pressure',
  fuel_efficiency: 'unit.fuel_efficiency',
  soon_km: 'soon_km',
  soon_days: 'soon_days',
};

async function loadPrefs(settings: SettingsRepository): Promise<Prefs> {
  const language = (await settings.get('language', pickLanguage(getLocales()[0]?.languageCode ?? null))) as Language;

  const get = (key: keyof Prefs) => settings.get(SETTING_OF[key], String(DEFAULT_PREFS[key as keyof typeof DEFAULT_PREFS]));

  return {
    language,
    currency: await get('currency'),
    length: await get('length'),
    volume: await get('volume'),
    pressure: await get('pressure'),
    fuel_efficiency: await get('fuel_efficiency'),
    soon_km: Number(await get('soon_km')),
    soon_days: Number(await get('soon_days')),
  };
}

async function openDefaultDb(): Promise<Db> {
  const SQLite = await import('expo-sqlite');

  const db = await SQLite.openDatabaseAsync('carify.db');

  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: (sql, params) => db.runAsync(sql, params),
    getAllAsync: (sql, params) => db.getAllAsync(sql, params),
    getFirstAsync: (sql, params) => db.getFirstAsync(sql, params),
    withTransactionAsync: (task) => db.withTransactionAsync(task),
  };
}

type Core = Omit<App, 'prefs' | 'setPref' | 'version' | 'afterWrite' | 'reloadPrefs' | 'notifications'> & { prefs: Prefs };

/** Opens the database (or uses the given one, in tests), migrates it and loads preferences. */
export function AppProvider({ db: given, children }: { db?: Db; children: ReactNode }) {
  const [core, setCore] = useState<Core | null>(null);

  const [prefs, setPrefs] = useState<Prefs | null>(null);

  const [version, setVersion] = useState(0);

  const { t } = useT();

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const db = given ?? (await openDefaultDb());

      await migrate(db);

      const settings = new SettingsRepository(db);

      const loaded = await loadPrefs(settings);

      await initI18n(loaded.language);

      // No reload here: a stored language whose direction differs (a restored backup, a device
      // language change) gets its layout from the next start, which avoids a reload loop.
      setDirection(loaded.language);

      if (!cancelled) {
        setPrefs(loaded);

        setCore({
          db,
          cars: new CarRepository(db),
          records: new RecordRepository(db),
          maintenance: new MaintenanceRepository(db),
          settings,
          prefs: loaded,
        });
      }
    })().catch((error) => console.error('app storage could not be opened', error));

    return () => {
      cancelled = true;
    };
  }, [given]);

  const notifications = useMemo(() => (core ? new NotificationService(core.db, t) : null), [core, t]);

  // The write has already committed: reminders are recomputed in the background, and a failure
  // there must not make the screen think the save failed (the user would save twice).
  const afterWrite = useCallback(async () => {
    setVersion((v) => v + 1);

    notifications?.reconcile(nowLocal()).catch((error) => console.warn('reminders not updated', error));
  }, [notifications]);

  const setPref = useCallback(
    async <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
      await core!.settings.set(SETTING_OF[key], String(value));

      setPrefs((p) => ({ ...p!, [key]: value }));

      setVersion((v) => v + 1);
    },
    [core],
  );

  const reloadPrefs = useCallback(async () => {
    const loaded = await loadPrefs(core!.settings);

    setPrefs(loaded);

    setVersion((v) => v + 1);

    if (loaded.language !== prefs?.language) {
      await applyLanguage(loaded.language);
    }
  }, [core, prefs?.language]);

  if (core === null || prefs === null || notifications === null) {
    return null;
  }

  return (
    <AppContext.Provider value={{ ...core, prefs, setPref, version, afterWrite, reloadPrefs, notifications }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): App {
  const app = useContext(AppContext);

  if (app === null) {
    throw new Error('useApp must be used inside AppProvider');
  }

  return app;
}

/** Runs the loader on mount and after every write; undefined until the first load finishes. */
export function useLoad<T>(loader: (app: App) => Promise<T>, deps: unknown[] = []): T | undefined {
  const app = useApp();

  const [value, setValue] = useState<T>();

  useEffect(() => {
    let cancelled = false;

    loader(app)
      .then((v) => {
        if (!cancelled) {
          setValue(v);
        }
      })
      .catch((error) => console.warn('screen data not loaded', error));

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.version, app.prefs, ...deps]);

  return value;
}
