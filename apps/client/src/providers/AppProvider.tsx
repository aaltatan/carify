import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Db } from "../data/db";
import { migrate } from "../data/migrations";
import { CarRepository } from "../data/repositories/cars";
import { MaintenanceRepository } from "../data/repositories/maintenance";
import { RecordRepository } from "../data/repositories/records";
import { type SettingKey, SettingsRepository } from "../data/repositories/settings";
import { openTauriDb } from "../data/tauriDb";
import { applyLanguage, type Language, pickLanguage, useT } from "../i18n";
import { createNotifier, type Notifier, tauriSender } from "../notifications/notifier";
import { syncSoon } from "../sync/loop";
import { DEFAULT_PREFS, type Prefs } from "./prefs";

export type { Notifier };

export type App = {
  db: Db;
  cars: CarRepository;
  records: RecordRepository;
  maintenance: MaintenanceRepository;
  settings: SettingsRepository;
  notifications: Notifier;
  prefs: Prefs;
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void>;
  /** Bumps after every write, so screens reload what they show. */
  version: number;
  /** Call after saving anything: reloads screens and reschedules reminders in the background. */
  afterWrite(): Promise<void>;
  /** Rereads every preference from the database, after a backup import replaced them. */
  reloadPrefs(): Promise<void>;
  /** Call after a sync round brought in other devices' changes: reloads settings, screens and reminders. */
  afterSync(): void;
};

const AppContext = createContext<App | null>(null);

const SETTING_OF: Record<keyof Prefs, SettingKey> = {
  language: "language",
  currency: "currency",
  length: "unit.length",
  volume: "unit.volume",
  pressure: "unit.pressure",
  fuel_efficiency: "unit.fuel_efficiency",
  soon_km: "soon_km",
  soon_days: "soon_days",
  notify_time: "notify_time",
  doc_lead_days: "doc_lead_days",
  km_nudge_days: "km_nudge_days",
};

async function loadPrefs(settings: SettingsRepository): Promise<Prefs> {
  const language = (await settings.get("language", pickLanguage(navigator.language.split("-")[0] ?? null))) as Language;

  const get = (key: keyof Prefs) =>
    settings.get(SETTING_OF[key], String(DEFAULT_PREFS[key as keyof typeof DEFAULT_PREFS]));

  return {
    language,
    currency: await get("currency"),
    length: await get("length"),
    volume: await get("volume"),
    pressure: await get("pressure"),
    fuel_efficiency: await get("fuel_efficiency"),
    soon_km: Number(await get("soon_km")),
    soon_days: Number(await get("soon_days")),
    notify_time: await get("notify_time"),
    doc_lead_days: Number(await get("doc_lead_days")),
    km_nudge_days: Number(await get("km_nudge_days")),
  };
}

// One shared connection: StrictMode runs the effect twice, and two concurrent migrations would
// collide on it, so each db is migrated once. A failure is forgotten so a retry can run again.
const migrated = new WeakMap<Db, Promise<void>>();

function migrateOnce(db: Db): Promise<void> {
  let done = migrated.get(db);

  if (!done) {
    done = migrate(db).catch((error) => {
      migrated.delete(db);

      throw error;
    });

    migrated.set(db, done);
  }

  return done;
}

let opening: Promise<Db> | undefined;

const openDefaultDb = () =>
  (opening ??= openTauriDb().catch((error) => {
    opening = undefined;

    throw error;
  }));

type Core = Omit<App, "prefs" | "setPref" | "version" | "afterWrite" | "reloadPrefs" | "afterSync" | "notifications">;

/** Opens the database (or uses the given one, in tests), migrates it and loads preferences. */
export function AppProvider({ db: given, notifier, children }: { db?: Db; notifier?: Notifier; children: ReactNode }) {
  const [core, setCore] = useState<Core | null>(null);

  const [prefs, setPrefs] = useState<Prefs | null>(null);

  const [version, setVersion] = useState(0);

  const [failure, setFailure] = useState<string | null>(null);

  const { t } = useT();

  // Tests inject a fake notifier; otherwise the real one is built once the database is open.
  const notifications = useMemo(
    () => notifier ?? (core && createNotifier({ db: core.db, sender: tauriSender })),
    [notifier, core],
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const db = given ?? (await openDefaultDb());

      await migrateOnce(db);

      const settings = new SettingsRepository(db);

      const loaded = await loadPrefs(settings);

      await applyLanguage(loaded.language);

      if (!cancelled) {
        setPrefs(loaded);

        setCore({
          db,
          cars: new CarRepository(db),
          records: new RecordRepository(db),
          maintenance: new MaintenanceRepository(db),
          settings,
        });
      }
    })().catch((error) => {
      console.error("app storage could not be opened", error);

      if (!cancelled) {
        setFailure(error instanceof Error ? error.message : String(error));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [given]);

  // The write has already committed: reminders are rescheduled in the background, and a failure
  // there must not make the screen think the save failed (the user would save twice).
  const afterWrite = useCallback(async () => {
    setVersion((v) => v + 1);

    syncSoon();

    notifications?.reschedule().catch((error) => console.warn("reminders not updated", error));
  }, [notifications]);

  const setPref = useCallback(
    async <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
      if (core === null) {
        throw new Error("storage is not open yet");
      }

      await core.settings.set(SETTING_OF[key], String(value));

      setPrefs((p) => p && { ...p, [key]: value });

      setVersion((v) => v + 1);

      syncSoon();

      if (key === "language") {
        await applyLanguage(value as Language);
      }
    },
    [core],
  );

  const reloadPrefs = useCallback(async () => {
    if (core === null) {
      throw new Error("storage is not open yet");
    }

    const loaded = await loadPrefs(core.settings);

    setPrefs(loaded);

    setVersion((v) => v + 1);

    await applyLanguage(loaded.language);
  }, [core]);

  // reloadPrefs bumps the version, so screens reload what sync brought in.
  const afterSync = useCallback(() => {
    reloadPrefs()
      .then(() => notifications?.reschedule())
      .catch((error) => console.warn("synced changes not reloaded", error));
  }, [reloadPrefs, notifications]);

  if (failure !== null) {
    return (
      <div role="alert" className="p-4">
        <p className="font-semibold">{t("app.open_failed")}</p>

        <p className="text-sm text-muted">{failure}</p>
      </div>
    );
  }

  if (core === null || prefs === null || notifications === null) {
    return null;
  }

  return (
    <AppContext.Provider value={{ ...core, prefs, setPref, version, afterWrite, reloadPrefs, afterSync, notifications }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): App {
  const app = useContext(AppContext);

  if (app === null) {
    throw new Error("useApp must be used inside AppProvider");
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
      .catch((error) => console.warn("screen data not loaded", error));

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.version, app.prefs, ...deps]);

  return value;
}
