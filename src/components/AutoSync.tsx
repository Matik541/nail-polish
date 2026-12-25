"use client";

import { useEffect } from "react";
import { getLastSyncAttemptAt, requestSync } from "@/lib/auto-sync";
import { onLocalChange, useStore } from "@/lib/store";

const DEBOUNCE_MS = 3000;
const VISIBILITY_COOLDOWN_MS = 30_000;
const POLL_INTERVAL_MS = 5 * 60 * 1000;

export function AutoSync() {
  const { loaded } = useStore();

  useEffect(() => {
    if (!loaded) return;

    void requestSync("start");

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOnline = () => {
      void requestSync("online");
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - getLastSyncAttemptAt() > VISIBILITY_COOLDOWN_MS) {
        void requestSync("visibility");
      }
    };

    const unsubscribeLocal = onLocalChange(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void requestSync("change");
      }, DEBOUNCE_MS);
    });

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void requestSync("interval");
      }
    }, POLL_INTERVAL_MS);

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
      unsubscribeLocal();
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(interval);
    };
  }, [loaded]);

  return null;
}
