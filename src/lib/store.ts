"use client";

import { useSyncExternalStore } from "react";
import { repo } from "./db";
import { DEFAULT_SETTINGS, type Polish, type SavedLayout, type Settings } from "./types";

/* ------------------------------------------------------------------ */
/*  Prosty globalny store (bez dodatkowych bibliotek)                  */
/* ------------------------------------------------------------------ */

interface State {
  loaded: boolean;
  error?: string;
  polishes: Polish[];
  settings: Settings;
  layout: SavedLayout | null;
}

const SETTINGS_KEY = "lakiery-settings";
const LAYOUT_KEY = "lakiery-layout";

const SERVER_STATE: State = { loaded: false, polishes: [], settings: DEFAULT_SETTINGS, layout: null };
let state: State = SERVER_STATE;
const listeners = new Set<() => void>();
let initStarted = false;

function emit(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function init() {
  if (initStarted || typeof window === "undefined") return;
  initStarted = true;
  const settings = readJson<Settings>(SETTINGS_KEY, DEFAULT_SETTINGS);
  let layout: SavedLayout | null = null;
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    layout = raw ? JSON.parse(raw) : null;
  } catch {}
  repo
    .getAll()
    .then((polishes) => emit({ loaded: true, polishes, settings, layout }))
    .catch((e) => emit({ loaded: true, error: String(e), settings, layout }));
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
  emit({ polishes: exists ? state.polishes.map((x) => (x.id === p.id ? p : x)) : [...state.polishes, p] });
}

export async function deletePolish(id: string) {
  await repo.remove(id);
  const polishes = state.polishes.filter((x) => x.id !== id);
  let layout = state.layout;
  if (layout && layout.slots[id]) {
    const slots = { ...layout.slots };
    delete slots[id];
    layout = { ...layout, slots };
    saveLayout(layout);
  }
  emit({ polishes });
}

export async function replaceAll(list: Polish[]) {
  await repo.clear();
  await repo.putMany(list);
  emit({ polishes: list });
}

export async function mergeMany(list: Polish[]) {
  await repo.putMany(list);
  const map = new Map(state.polishes.map((p) => [p.id, p]));
  for (const p of list) map.set(p.id, p);
  emit({ polishes: [...map.values()] });
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  emit({ settings });
}

export function saveLayout(layout: SavedLayout | null) {
  if (layout) localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  else localStorage.removeItem(LAYOUT_KEY);
  emit({ layout });
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
