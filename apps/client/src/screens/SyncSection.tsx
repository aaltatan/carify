import { useState } from "react";
import { useT } from "../i18n";
import { useApp } from "../providers/AppProvider";
import { signIn, signOut, useAccount } from "../sync/account";
import { startSync, stop, syncNow, useSyncStatus } from "../sync/loop";
import { EncryptionSection } from "./EncryptionSection";

const KNOWN_ERRORS = ["signed_out", "not_configured", "locked"];

/** One line saying how sync is doing; empty when this device isn't syncing at all. */
function SyncStatusLine() {
  const { t } = useT();

  const { prefs } = useApp();

  const { state, lastSyncAt, error, clockOff } = useSyncStatus();

  const message =
    error !== null && KNOWN_ERRORS.includes(error)
      ? t(`sync.${error}`)
      : state === "syncing"
        ? t("sync.syncing")
        : state === "error"
          ? t("sync.error", { error: error ?? "" })
          : state === "idle" && lastSyncAt
            ? t("sync.synced", { time: new Intl.DateTimeFormat(prefs.language, { timeStyle: "short" }).format(lastSyncAt) })
            : null;

  return (
    <div role="status" className="mt-2 text-sm">
      {message && <p className={error ? "text-red-600" : "opacity-70"}>{message}</p>}

      {clockOff && <p className="text-amber-700">{t("sync.clock_off")}</p>}
    </div>
  );
}

/** Settings → Google Drive sync: sign in or out, sync now. */
export function SyncSection() {
  const { t } = useT();

  const { db, afterSync } = useApp();

  const { configured, account } = useAccount();

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);

    setError(null);

    try {
      await signIn(db);

      await startSync(db, afterSync);
    } catch (e) {
      const message = String(e);

      setError(message === "not_configured" ? t("sync.not_configured") : message);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    stop();

    await signOut();
  };

  return (
    <section>
      <h2 className="mb-2 mt-6 font-bold">{t("sync.title")}</h2>

      <p className="mb-3 text-sm opacity-70">{t("sync.explain")}</p>

      {account ? (
        <>
          <p dir="auto" className="mb-2">
            {t("sync.signed_in_as", { name: account.name })}
          </p>

          <div className="flex gap-2">
            <button className="rounded-md bg-blue-600 px-4 py-2 text-white" onClick={syncNow}>
              {t("sync.now")}
            </button>

            <button className="rounded-md border border-neutral-400 px-3 py-2" onClick={() => void disconnect()}>
              {t("sync.sign_out")}
            </button>
          </div>
        </>
      ) : (
        <button
          className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          disabled={busy || !configured}
          onClick={() => void connect()}
        >
          {busy ? t("sync.signing_in") : t("sync.sign_in")}
        </button>
      )}

      {!configured && <p className="mt-2 text-sm opacity-70">{t("sync.not_configured")}</p>}

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <SyncStatusLine />

      {account && <EncryptionSection />}
    </section>
  );
}
