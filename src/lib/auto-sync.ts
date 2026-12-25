"use client";

import { useSyncExternalStore } from "react";
import { getLocalRevision, getState } from "./store";
import { SyncAuthError, syncWithServer } from "./sync";

export interface AutoSyncStatus {
  state: "idle" | "syncing" | "ok" | "offline" | "unauthorized" | "error";
  message?: string;
  at?: number;
}

const SERVER_STATUS: AutoSyncStatus = { state: "idle" };
let currentStatus: AutoSyncStatus = SERVER_STATUS;
const listeners = new Set<() => void>();

let inFlight: Promise<void> | null = null;
let pending = false;
let lastAttemptAt = 0;

function emitStatus(next: AutoSyncStatus) {
  currentStatus = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useAutoSyncStatus(): AutoSyncStatus {
  return useSyncExternalStore(
    subscribe,
    () => currentStatus,
    () => SERVER_STATUS,
  );
}

export function getLastSyncAttemptAt(): number {
  return lastAttemptAt;
}

export function requestSync(reason: string): Promise<void> {
  void reason;
  if (typeof window === "undefined") return Promise.resolve();
  if (!getState().loaded) return Promise.resolve();

  if (navigator.onLine === false) {
    lastAttemptAt = Date.now();
    emitStatus({ state: "offline", message: "Brak internetu" });
    return Promise.resolve();
  }

  if (inFlight) {
    pending = true;
    return inFlight;
  }

  inFlight = (async () => {
    try {
      emitStatus({ state: "syncing" });
      let attempts = 0;
      do {
        pending = false;
        attempts++;
        lastAttemptAt = Date.now();
        const rev = getLocalRevision();
        const s = getState();
        const res = await syncWithServer(
          {
            polishes: s.polishes,
            settings: s.settings,
            settingsUpdatedAt: s.settingsUpdatedAt,
            layout: s.layout,
            layoutUpdatedAt: s.layoutUpdatedAt,
            deleted: s.deleted,
          },
          undefined,
          { shouldApply: () => getLocalRevision() === rev },
        );
        if (!res.applied) {
          pending = true;
        }
      } while (pending && attempts < 3);

      emitStatus({ state: "ok", at: Date.now() });
    } catch (err) {
      if (err instanceof SyncAuthError) {
        emitStatus({ state: "unauthorized", message: err.message });
      } else if (err instanceof TypeError) {
        emitStatus({ state: "offline", message: "Brak połączenia z serwerem" });
      } else {
        emitStatus({
          state: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}
