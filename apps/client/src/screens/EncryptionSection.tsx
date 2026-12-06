import { useEffect, useState } from "react";
import { useT } from "../i18n";
import { useApp } from "../providers/AppProvider";
import { rustCipher, setPassphrase, unlock } from "../sync/cipher";
import { encryptionChanged, useSyncStatus } from "../sync/loop";

const MIN_LENGTH = 8;

const field = "block w-full max-w-xs rounded-md border border-neutral-400 px-2 py-1";

const primary = "rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50";

/** Under Google Drive sync: turn end-to-end encryption on, or unlock it on another device. */
export function EncryptionSection() {
  const { t } = useT();

  const { db } = useApp();

  const [status, setStatus] = useState<"off" | "ready" | "locked" | null>(null);

  const [first, setFirst] = useState("");

  const [second, setSecond] = useState("");

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // A sync round may bring in the keyring another device made.
  const syncState = useSyncStatus((s) => s.state);

  useEffect(() => {
    rustCipher(db)
      .status()
      .then(setStatus, (e: unknown) => setError(String(e)));
  }, [db, syncState]);

  async function run(job: () => Promise<void>) {
    setBusy(true);

    setError(null);

    try {
      await job();

      setFirst("");

      setSecond("");

      setStatus(await rustCipher(db).status());

      await encryptionChanged(db);
    } catch (e) {
      setError(String(e) === "wrong_passphrase" ? t("crypto.wrong") : String(e));
    } finally {
      setBusy(false);
    }
  }

  function turnOn() {
    if (first.length < MIN_LENGTH) {
      setError(t("crypto.too_short", { min: MIN_LENGTH }));
    } else if (first !== second) {
      setError(t("crypto.mismatch"));
    } else {
      void run(() => setPassphrase(db, first));
    }
  }

  return (
    <div className="mt-4 space-y-2 border-t border-neutral-300 pt-3">
      <h3 className="font-semibold">{t("crypto.title")}</h3>

      {status === "ready" && <p>{t("crypto.on")}</p>}

      {status === "off" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();

            turnOn();
          }}
        >
          <p className="text-sm opacity-70">{t("crypto.explain")}</p>

          <input
            type="password"
            autoComplete="new-password"
            value={first}
            placeholder={t("crypto.passphrase")}
            aria-label={t("crypto.passphrase")}
            onChange={(e) => setFirst(e.target.value)}
            className={field}
          />

          <input
            type="password"
            autoComplete="new-password"
            value={second}
            placeholder={t("crypto.repeat")}
            aria-label={t("crypto.repeat")}
            onChange={(e) => setSecond(e.target.value)}
            className={field}
          />

          <button type="submit" className={primary} disabled={busy}>
            {busy ? t("crypto.working") : t("crypto.turn_on")}
          </button>
        </form>
      )}

      {status === "locked" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();

            void run(() => unlock(db, first));
          }}
        >
          <p className="text-sm opacity-70">{t("crypto.locked_explain")}</p>

          <input
            type="password"
            autoComplete="current-password"
            value={first}
            placeholder={t("crypto.passphrase")}
            aria-label={t("crypto.passphrase")}
            onChange={(e) => setFirst(e.target.value)}
            className={field}
          />

          <button type="submit" className={primary} disabled={busy || first === ""}>
            {busy ? t("crypto.working") : t("crypto.unlock")}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
