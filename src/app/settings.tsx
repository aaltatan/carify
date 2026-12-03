import { Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, HelperText, List, SegmentedButtons, Text } from 'react-native-paper';

import { BackupError, importBackup } from '@/data/backup';
import { pickBackupFile, shareBackup } from '@/data/backupFiles';
import { currencyDecimals } from '@/domain/money';
import { parseLocaleNumber } from '@/domain/numbers';
import { labelKey, units } from '@/domain/units';
import { applyLanguage, type Language, useT } from '@/i18n';
import { useApp } from '@/providers/AppProvider';
import { PREF_UNITS, type PrefUnitKey } from '@/providers/prefs';
import { NumberField, SelectField, TextField } from '@/ui/fields';

const UNIT_LABELS: Record<PrefUnitKey, string> = {
  length: 'settings.unit_length',
  volume: 'settings.unit_volume',
  pressure: 'settings.unit_pressure',
  fuel_efficiency: 'settings.unit_fuel_efficiency',
};

const FAMILY: Record<PrefUnitKey, Parameters<typeof labelKey>[0]> = {
  length: 'length',
  volume: 'volume',
  pressure: 'pressure',
  fuel_efficiency: 'fuel_efficiency',
};

function validCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) {
    return false;
  }

  try {
    currencyDecimals(code);

    return true;
  } catch {
    return false;
  }
}

export default function Settings() {
  const { t } = useT();

  const { db, prefs, setPref, afterWrite } = useApp();

  const [currency, setCurrency] = useState(prefs.currency);

  const [soonKm, setSoonKm] = useState(String(prefs.soon_km));

  const [soonDays, setSoonDays] = useState(String(prefs.soon_days));

  const [errors, setErrors] = useState<{ currency?: string; reminders?: string }>({});

  const [backupMessage, setBackupMessage] = useState<{ text: string; error: boolean }>();

  const save = async () => {
    const code = currency.trim().toUpperCase();

    const km = parseLocaleNumber(soonKm);

    const days = parseLocaleNumber(soonDays);

    const found = {
      currency: validCurrency(code) ? undefined : t('settings.invalid_currency'),
      reminders: km === null || days === null || km < 0 || days < 0 ? t('common.invalid') : undefined,
    };

    setErrors(found);

    if (found.currency || found.reminders) {
      return;
    }

    await setPref('currency', code);

    await setPref('soon_km', Math.round(km!));

    await setPref('soon_days', Math.round(days!));
  };

  const importFile = async () => {
    try {
      const raw = await pickBackupFile();

      if (raw === null) {
        return;
      }

      const result = await importBackup(db, raw);

      await afterWrite();

      setBackupMessage({ text: t('settings.import_done', result), error: false });
    } catch (error) {
      if (!(error instanceof BackupError)) {
        console.warn('backup import failed', error);
      }

      setBackupMessage({ text: t('settings.import_failed'), error: true });
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('settings.title') }} />

      <List.Subheader>{t('settings.language')}</List.Subheader>
      <SegmentedButtons
        value={prefs.language}
        onValueChange={async (value) => {
          await setPref('language', value as Language);

          await applyLanguage(value as Language);
        }}
        buttons={[
          { value: 'en', label: t('language.en') },
          { value: 'ar', label: t('language.ar') },
        ]}
      />

      <List.Subheader>{t('settings.units')}</List.Subheader>
      {(Object.keys(PREF_UNITS) as PrefUnitKey[]).map((key) => (
        <SelectField
          key={key}
          label={t(UNIT_LABELS[key])}
          value={prefs[key]}
          options={PREF_UNITS[key]
            .filter((u) => units.has(FAMILY[key], u))
            .map((u) => ({ value: u, label: t(labelKey(FAMILY[key], u)) }))}
          onChange={(unit) => setPref(key, unit)}
        />
      ))}

      <List.Subheader>{t('settings.currency')}</List.Subheader>
      <TextField label={t('settings.currency')} value={currency} onChange={setCurrency} error={errors.currency} />
      {errors.currency === undefined && <HelperText type="info">{t('settings.currency_hint')}</HelperText>}

      <List.Subheader>{t('settings.reminders')}</List.Subheader>
      <NumberField label={t('maintenance.soon_distance')} value={soonKm} onChange={setSoonKm} error={errors.reminders} />
      <NumberField label={t('maintenance.soon_days')} value={soonDays} onChange={setSoonDays} />

      <Button mode="contained" onPress={save} style={styles.save}>
        {t('common.save')}
      </Button>

      <List.Subheader>{t('settings.backup')}</List.Subheader>
      <Button mode="outlined" icon="export" onPress={() => shareBackup(db)} style={styles.button}>
        {t('settings.export')}
      </Button>
      <Button mode="outlined" icon="import" onPress={importFile} style={styles.button}>
        {t('settings.import')}
      </Button>
      {backupMessage && <Text style={backupMessage.error ? styles.error : undefined}>{backupMessage.text}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  save: { marginTop: 8 },
  button: { marginBottom: 8 },
  error: { color: '#B3261E' },
});
