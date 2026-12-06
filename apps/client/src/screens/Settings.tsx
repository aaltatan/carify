import { useState } from "react";
import { BackupError, importBackup } from "../data/backup";
import { openBackupFile, saveBackupFile } from "../data/backupFiles";
import { changeCurrency } from "../data/currency";
import { isCurrency } from "../domain/money";
import { parseLocaleNumber } from "../domain/numbers";
import { type FamilyId, labelKey, units } from "../domain/units";
import { type Language, useT } from "../i18n";
import { useApp } from "../providers/AppProvider";
import { PREF_UNITS, type PrefUnitKey } from "../providers/prefs";
import { isSignedIn, useAccount } from "../sync/account";
import { NumberField, SelectField, TextField } from "../ui/fields";
import { SyncSection } from "./SyncSection";

const UNIT_LABELS: Record<PrefUnitKey, string> = {
  length: "settings.unit_length",
  volume: "settings.unit_volume",
  pressure: "settings.unit_pressure",
  fuel_efficiency: "settings.unit_fuel_efficiency",
};

const LANGUAGES: Language[] = ["en", "ar"];

export function Settings() {
  const { t } = useT();

  const { db, prefs, setPref, afterWrite, reloadPrefs } = useApp();

  // Subscribes, so signing in or out re-renders the locks below.
  const signedIn = useAccount(() => isSignedIn());

  const [currency, setCurrency] = useState(prefs.currency);

  const [soonKm, setSoonKm] = useState(String(prefs.soon_km));

  const [soonDays, setSoonDays] = useState(String(prefs.soon_days));

  // Prefs a sync brought in replace the fields, except one the user has changed and not saved yet.
  const [seeded, setSeeded] = useState({ km: prefs.soon_km, days: prefs.soon_days });

  if (prefs.soon_km !== seeded.km || prefs.soon_days !== seeded.days) {
    setSeeded({ km: prefs.soon_km, days: prefs.soon_days });

    if (soonKm === String(seeded.km)) {
      setSoonKm(String(prefs.soon_km));
    }

    if (soonDays === String(seeded.days)) {
      setSoonDays(String(prefs.soon_days));
    }
  }

  const [errors, setErrors] = useState<{ currency?: string; reminders?: string }>({});

  const [message, setMessage] = useState<{ text: string; error: boolean }>();

  const save = async () => {
    const code = currency.trim().toUpperCase();

    const km = parseLocaleNumber(soonKm);

    const days = parseLocaleNumber(soonDays);

    const found = {
      currency: isCurrency(code) ? undefined : t("settings.invalid_currency"),
      reminders: km === null || days === null || km < 0 || days < 0 ? t("common.invalid") : undefined,
    };

    setErrors(found);

    if (found.currency || found.reminders || km === null || days === null) {
      return;
    }

    // A signed-in currency change would rescale amounts other devices already synced.
    if (code !== prefs.currency && !signedIn) {
      await changeCurrency(db, prefs.currency, code);

      await setPref("currency", code);
    }

    await setPref("soon_km", Math.round(km));

    await setPref("soon_days", Math.round(days));
  };

  const exportFile = async () => {
    try {
      if (await saveBackupFile(db)) {
        setMessage({ text: t("settings.export_done"), error: false });
      }
    } catch (error) {
      console.warn("backup not exported", error);

      setMessage({ text: t("settings.export_failed"), error: true });
    }
  };

  const importFile = async () => {
    try {
      const raw = await openBackupFile();

      if (raw === null) {
        return;
      }

      const result = await importBackup(db, raw);

      await afterWrite();

      await reloadPrefs();

      setMessage({ text: t("settings.import_done", result), error: false });
    } catch (error) {
      if (!(error instanceof BackupError)) {
        console.warn("backup import failed", error);
      }

      setMessage({ text: t("settings.import_failed"), error: true });
    }
  };

  return (
    <div className="p-4 pb-12">
      <h2 className="mb-2 font-bold">{t("settings.language")}</h2>

      <div className="mb-4 flex gap-2" role="group" aria-label={t("settings.language")}>
        {LANGUAGES.map((language) => (
          <button
            key={language}
            aria-pressed={prefs.language === language}
            className="rounded-md border border-neutral-400 px-3 py-2 aria-pressed:bg-neutral-200 aria-pressed:font-bold dark:aria-pressed:bg-neutral-700"
            onClick={() => setPref("language", language)}
          >
            {t(`language.${language}`)}
          </button>
        ))}
      </div>

      <h2 className="mb-2 font-bold">{t("settings.units")}</h2>

      {(Object.keys(PREF_UNITS) as PrefUnitKey[]).map((key) => (
        <SelectField
          key={key}
          label={t(UNIT_LABELS[key])}
          value={prefs[key]}
          options={PREF_UNITS[key]
            .filter((u) => units.has(key as FamilyId, u))
            .map((u) => ({ value: u, label: t(labelKey(key as FamilyId, u)) }))}
          onChange={(unit) => setPref(key, unit)}
        />
      ))}

      <h2 className="mb-2 font-bold">{t("settings.currency")}</h2>

      <TextField label={t("settings.currency")} value={currency} onChange={setCurrency} error={errors.currency} disabled={signedIn} />

      {errors.currency === undefined && (
        <p className="mb-3 text-sm opacity-70">{t(signedIn ? "settings.currency_signed_in" : "settings.currency_hint")}</p>
      )}

      <h2 className="mb-2 font-bold">{t("settings.reminders")}</h2>

      <NumberField label={t("maintenance.soon_distance")} value={soonKm} onChange={setSoonKm} error={errors.reminders} />

      <NumberField label={t("maintenance.soon_days")} value={soonDays} onChange={setSoonDays} />

      <button className="mt-2 rounded-md bg-blue-600 px-4 py-2 text-white" onClick={save}>
        {t("common.save")}
      </button>

      <SyncSection />

      <h2 className="mb-2 mt-6 font-bold">{t("settings.backup")}</h2>

      <div className="flex gap-2">
        <button className="rounded-md border border-neutral-400 px-3 py-2" onClick={exportFile}>
          {t("settings.export")}
        </button>

        <button className="rounded-md border border-neutral-400 px-3 py-2 disabled:opacity-50" disabled={signedIn} onClick={importFile}>
          {t("settings.import")}
        </button>
      </div>

      {signedIn && <p className="mt-2 text-sm opacity-70">{t("settings.import_signed_in")}</p>}

      <p className="mt-2 text-sm opacity-70">{t("settings.import_cloud_first")}</p>

      {message && (
        <p role="status" className={message.error ? "mt-2 text-red-600" : "mt-2"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
