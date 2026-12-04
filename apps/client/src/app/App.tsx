import { useEffect } from "react";
import { AppProvider } from "../providers/AppProvider";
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

export default function App() {
  useHistoryBack();

  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
