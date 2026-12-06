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
import { NumberField, SelectField, TextField, TimeField } from "../ui/fields";
import { Icon } from "../ui/Icon";
import { SyncSection } from "./SyncSection";

const UNIT_LABELS: Record<PrefUnitKey, string> = {
  length: "settings.unit_length",
  volume: "settings.unit_volume",
  pressure: "settings.unit_pressure",
  fuel_efficiency: "settings.unit_fuel_efficiency",
};

const LANGUAGES: Language[] = ["en", "ar"];

const card = "card p-4";

const heading = "mb-3 font-semibold";

export function Settings() {
  const { t } = useT();

  const { db, prefs, setPref, afterWrite, reloadPrefs } = useApp();

  // Subscribes, so signing in or out re-renders the locks below.
  const signedIn = useAccount(() => isSignedIn());

  const [currency, setCurrency] = useState(prefs.currency);

  const [soonKm, setSoonKm] = useState(String(prefs.soon_km));

  const [soonDays, setSoonDays] = useState(String(prefs.soon_days));

  // Device-local, so no sync can change them under the user.
  const [notifyTime, setNotifyTime] = useState(prefs.notify_time);

  const [docDays, setDocDays] = useState(String(prefs.doc_lead_days));

  const [nudgeDays, setNudgeDays] = useState(String(prefs.km_nudge_days));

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

  const [errors, setErrors] = useState<{ currency?: string; reminders?: string; notifications?: string }>({});

  const [message, setMessage] = useState<{ text: string; error: boolean }>();

  // Units and language apply at once; currency and reminders wait for Save, which says when it is done.
  const [saved, setSaved] = useState(false);

  const edit = (setter: (v: string) => void) => (v: string) => {
    setter(v);

    setSaved(false);
  };

  const save = async () => {
    const code = currency.trim().toUpperCase();

    const km = parseLocaleNumber(soonKm);

    const days = parseLocaleNumber(soonDays);

    const lead = parseLocaleNumber(docDays);

    const nudge = parseLocaleNumber(nudgeDays);

    const found = {
      currency: isCurrency(code) ? undefined : t("settings.invalid_currency"),
      reminders: km === null || days === null || km < 0 || days < 0 ? t("common.invalid") : undefined,
      notifications:
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(notifyTime) || lead === null || nudge === null || lead < 0 || nudge < 0
          ? t("common.invalid")
          : undefined,
    };

    setErrors(found);

    if (found.currency || found.reminders || found.notifications || km === null || days === null || lead === null || nudge === null) {
      return;
    }

    // A signed-in currency change would rescale amounts other devices already synced.
    if (code !== prefs.currency && !signedIn) {
      await changeCurrency(db, prefs.currency, code);

      await setPref("currency", code);
    }

    await setPref("soon_km", Math.round(km));

    await setPref("soon_days", Math.round(days));

    await setPref("notify_time", notifyTime);

    await setPref("doc_lead_days", Math.round(lead));

    await setPref("km_nudge_days", Math.round(nudge));

    // Reminders already handed to the OS move to the new time and lead days.
    await afterWrite();

    setSaved(true);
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
    <div className="space-y-4 p-4 pb-12">
      <section className={card}>
        <h2 className={heading}>{t("settings.language")}</h2>

        <div className="inline-flex rounded-lg border border-line bg-sunken p-1" role="group" aria-label={t("settings.language")}>
          {LANGUAGES.map((language) => (
            <button
              key={language}
              aria-pressed={prefs.language === language}
              className="min-h-10 cursor-pointer rounded-md px-4 text-muted transition-colors aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-sm"
              onClick={() => setPref("language", language)}
            >
              {t(`language.${language}`)}
            </button>
          ))}
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>{t("settings.units")}</h2>

        <div className="grid gap-x-3 sm:grid-cols-2">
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
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>{t("settings.currency")}</h2>

        <TextField label={t("settings.currency")} value={currency} onChange={edit(setCurrency)} error={errors.currency} disabled={signedIn} />

        {errors.currency === undefined && (
          <p className="-mt-2 mb-4 text-sm text-muted">{t(signedIn ? "settings.currency_signed_in" : "settings.currency_hint")}</p>
        )}

        <h2 className={`${heading} mt-6`}>{t("settings.reminders")}</h2>

        <div className="grid items-end gap-x-3 sm:grid-cols-2">
          <NumberField
            label={`${t("maintenance.soon_distance")} (${t(labelKey("length", "km"))})`}
            value={soonKm}
            onChange={edit(setSoonKm)}
            error={errors.reminders}
          />

          <NumberField label={t("maintenance.soon_days")} value={soonDays} onChange={edit(setSoonDays)} />
        </div>

        <h2 className={`${heading} mt-6`}>{t("settings.notifications")}</h2>

        <div className="grid items-end gap-x-3 sm:grid-cols-3">
          <TimeField label={t("settings.notify_time")} value={notifyTime} onChange={edit(setNotifyTime)} />

          <NumberField label={t("settings.doc_lead_days")} value={docDays} onChange={edit(setDocDays)} error={errors.notifications} />

          <NumberField label={t("settings.km_nudge_days")} value={nudgeDays} onChange={edit(setNudgeDays)} />
        </div>

        <p className="-mt-2 mb-4 text-sm text-muted">{t("settings.notifications_hint")}</p>

        <div className="flex items-center gap-3">
          <button className="btn btn-primary" onClick={save}>
            {t("common.save")}
          </button>

          {saved && (
            <span role="status" className="flex items-center gap-1.5 text-sm text-ok">
              <Icon name="check" className="size-4" />

              {t("common.saved")}
            </span>
          )}
        </div>
      </section>

      <section className={card}>
        <SyncSection />
      </section>

      <section className={card}>
        <h2 className={heading}>{t("settings.backup")}</h2>

        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary" onClick={exportFile}>
            {t("settings.export")}
          </button>

          <button className="btn btn-secondary" disabled={signedIn} onClick={importFile}>
            {t("settings.import")}
          </button>
        </div>

        {message && (
          <p role="status" className={`mt-3 text-sm ${message.error ? "text-danger" : "text-ok"}`}>
            {message.text}
          </p>
        )}

        {signedIn && <p className="mt-3 text-sm text-muted">{t("settings.import_signed_in")}</p>}

        <p className="mt-3 text-sm text-muted">{t("settings.import_cloud_first")}</p>
      </section>
    </div>
  );
}
