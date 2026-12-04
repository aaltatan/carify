import { useEffect } from "react";
import { ensurePermission } from "../notifications/notifier";
import { AppProvider, useApp } from "../providers/AppProvider";
import { loadAccount } from "../sync/account";
import { startSync, syncNow } from "../sync/loop";
import { useNav } from "./nav";
import { Shell } from "./Shell";

/**
 * Keeps one history entry per pushed screen, so the Android back button (a popstate) closes
 * screens first and leaves the app only from the root. In-app back buttons call history.back().
 * shortcut: reset() leaves stale entries, so a few extra back presses do nothing before exit.
 */
function useHistoryBack() {
  useEffect(() => {
    const unsubscribe = useNav.subscribe((state, prev) => {
      if (state.stack.length === prev.stack.length + 1) {
        history.pushState(null, "");
      }
    });

    const onPop = () => {
      useNav.getState().back();
    };

    window.addEventListener("popstate", onPop);

    return () => {
      unsubscribe();

      window.removeEventListener("popstate", onPop);
    };
  }, []);
}

const HOUR = 60 * 60 * 1000;

/** Asks for notification permission once, then recomputes reminders on start and every hour (desktop cannot schedule ahead). */
function Reminders() {
  const { notifications } = useApp();

  useEffect(() => {
    ensurePermission()
      .then(() => notifications.reschedule())
      .catch((error) => console.warn("reminders not set up", error));

    const timer = setInterval(() => {
      notifications.reschedule().catch((error) => console.warn("reminders not updated", error));
    }, HOUR);

    return () => clearInterval(timer);
  }, [notifications]);

  return null;
}

/** Starts the sync loop if this device is signed in, and syncs whenever the app comes back to the front. */
function Sync() {
  const { db, afterSync } = useApp();

  useEffect(() => {
    loadAccount(db)
      .then(() => startSync(db, afterSync))
      .catch((error) => console.warn("sync not started", error));
  }, [db, afterSync]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };

    document.addEventListener("visibilitychange", onVisible);

    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return null;
}

export default function App() {
  useHistoryBack();

  return (
    <AppProvider>
      <Reminders />

      <Sync />

      <Shell />
    </AppProvider>
  );
}
