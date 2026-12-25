"use client";

import { useSyncExternalStore } from "react";
import { repo } from "./db";
import { DEFAULT_SETTINGS, normalizeSettings, type Polish, type SavedLayout, type Settings } from "./types";

/* ------------------------------------------------------------------ */
/*  Prosty globalny store (bez dodatkowych bibliotek)                  */
/* ------------------------------------------------------------------ */

export interface State {
  loaded: boolean;
  error?: string;
  polishes: Polish[];
  settings: Settings;
  layout: SavedLayout | null;
  deleted: Record<string, number>;
  settingsUpdatedAt: number;
  layoutUpdatedAt: number;
  lastSyncAt: number | null;
}

const SETTINGS_KEY = "lakiery-settings";
const SETTINGS_TS_KEY = "lakiery-settings-ts";
const LAYOUT_KEY = "lakiery-layout";
const LAYOUT_TS_KEY = "lakiery-layout-ts";
const DELETED_KEY = "lakiery-deleted";
const LAST_SYNC_KEY = "lakiery-last-sync";

const SERVER_STATE: State = {
  loaded: false,
  polishes: [],
  settings: DEFAULT_SETTINGS,
  layout: null,
  deleted: {},
  settingsUpdatedAt: 0,
  layoutUpdatedAt: 0,
  lastSyncAt: null,
};
let state: State = SERVER_STATE;
const listeners = new Set<() => void>();
const localChangeListeners = new Set<() => void>();
let localRevision = 0;
let initStarted = false;

function emit(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function markLocalChange() {
  localRevision++;
  localChangeListeners.forEach((l) => l());
}

export function getState(): State {
  return state;
}

export function getLocalRevision(): number {
  return localRevision;
}

export function onLocalChange(cb: () => void): () => void {
  localChangeListeners.add(cb);
  return () => {
    localChangeListeners.delete(cb);
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function readNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}

function readDeleted(): Record<string, number> {
  try {
    const raw = localStorage.getItem(DELETED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeDeleted(deleted: Record<string, number>) {
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
  } catch {}
}

function init() {
  if (initStarted || typeof window === "undefined") return;
  initStarted = true;
  let settings = normalizeSettings(readJson<Settings>(SETTINGS_KEY, DEFAULT_SETTINGS));
  if (settings.rows === 7 && settings.cols === 6) {
    settings = { ...settings, rows: 6, cols: 7 };
    const updatedAt = Date.now();
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(SETTINGS_TS_KEY, String(updatedAt));
    localStorage.removeItem(LAYOUT_KEY);
    localStorage.removeItem(LAYOUT_TS_KEY);
  }
  const settingsUpdatedAt = readNumber(SETTINGS_TS_KEY, 0);
  const layoutUpdatedAt = readNumber(LAYOUT_TS_KEY, 0);
  const deleted = readDeleted();
  const lastSyncRaw = readNumber(LAST_SYNC_KEY, 0);
  const lastSyncAt = lastSyncRaw > 0 ? lastSyncRaw : null;
  let layout: SavedLayout | null = null;
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    layout = raw ? JSON.parse(raw) : null;
  } catch {}
  repo
    .getAll()
    .then((polishes) =>
      emit({ loaded: true, polishes, settings, layout, deleted, settingsUpdatedAt, layoutUpdatedAt, lastSyncAt }),
    )
    .catch((e) =>
      emit({ loaded: true, error: String(e), settings, layout, deleted, settingsUpdatedAt, layoutUpdatedAt, lastSyncAt }),
    );
  // Poproś przeglądarkę, żeby nie kasowała danych przy braku miejsca
  navigator.storage?.persist?.().catch(() => {});
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  init();
  return () => listeners.delete(cb);
}

export function useStore(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
}

/* ------------------------------------------------------------------ */
/*  Akcje                                                              */
/* ------------------------------------------------------------------ */

export async function savePolish(p: Polish) {
  await repo.put(p);
  const exists = state.polishes.some((x) => x.id === p.id);
  let deleted = state.deleted;
  if (p.id in deleted) {
    deleted = { ...deleted };
    delete deleted[p.id];
    writeDeleted(deleted);
  }
  emit({
    polishes: exists ? state.polishes.map((x) => (x.id === p.id ? p : x)) : [...state.polishes, p],
    deleted,
  });
  markLocalChange();
}

export async function deletePolish(id: string) {
  await repo.remove(id);
  const polishes = state.polishes.filter((x) => x.id !== id);
  const deleted = { ...state.deleted, [id]: Date.now() };
  writeDeleted(deleted);
  let layout = state.layout;
  if (layout) {
    const prefix = `${id}#`;
    const keysToDelete = Object.keys(layout.slots).filter((k) => k === id || k.startsWith(prefix));
    if (keysToDelete.length > 0) {
      const slots = { ...layout.slots };
      for (const k of keysToDelete) delete slots[k];
      layout = { ...layout, slots };
      saveLayout(layout);
    }
  }
  emit({ polishes, deleted });
  markLocalChange();
}

export async function replaceAll(list: Polish[]) {
  await repo.clear();
  await repo.putMany(list);
  const now = Date.now();
  const nextIds = new Set(list.map((p) => p.id));
  const deleted: Record<string, number> = { ...state.deleted };
  for (const p of state.polishes) {
    if (!nextIds.has(p.id)) {
      deleted[p.id] = now;
    }
  }
  for (const p of list) {
    delete deleted[p.id];
  }
  writeDeleted(deleted);
  emit({ polishes: list, deleted });
  markLocalChange();
}

export async function mergeMany(list: Polish[]) {
  await repo.putMany(list);
  const map = new Map(state.polishes.map((p) => [p.id, p]));
  for (const p of list) map.set(p.id, p);
  emit({ polishes: [...map.values()] });
  markLocalChange();
}

export function saveSettings(settings: Settings, updatedAt = Date.now()) {
  const normalized = normalizeSettings(settings);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  localStorage.setItem(SETTINGS_TS_KEY, String(updatedAt));
  emit({ settings: normalized, settingsUpdatedAt: updatedAt });
  markLocalChange();
}

export function saveLayout(layout: SavedLayout | null, updatedAt = Date.now()) {
  if (layout) localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  else localStorage.removeItem(LAYOUT_KEY);
  localStorage.setItem(LAYOUT_TS_KEY, String(updatedAt));
  emit({ layout, layoutUpdatedAt: updatedAt });
  markLocalChange();
}

export function setLastSyncAt(ts: number) {
  localStorage.setItem(LAST_SYNC_KEY, String(ts));
  emit({ lastSyncAt: ts });
}

export async function applySyncedState(next: {
  polishes: Polish[];
  settings: Settings;
  settingsUpdatedAt: number;
  layout: SavedLayout | null;
  layoutUpdatedAt: number;
  deleted: Record<string, number>;
  syncedAt: number;
}) {
  const normalizedSettings = normalizeSettings(next.settings);
  await repo.clear();
  await repo.putMany(next.polishes);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalizedSettings));
  localStorage.setItem(SETTINGS_TS_KEY, String(next.settingsUpdatedAt));
  if (next.layout) localStorage.setItem(LAYOUT_KEY, JSON.stringify(next.layout));
  else localStorage.removeItem(LAYOUT_KEY);
  localStorage.setItem(LAYOUT_TS_KEY, String(next.layoutUpdatedAt));
  writeDeleted(next.deleted);
  localStorage.setItem(LAST_SYNC_KEY, String(next.syncedAt));
  emit({
    polishes: next.polishes,
    settings: normalizedSettings,
    settingsUpdatedAt: next.settingsUpdatedAt,
    layout: next.layout,
    layoutUpdatedAt: next.layoutUpdatedAt,
    deleted: next.deleted,
    lastSyncAt: next.syncedAt,
  });
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
