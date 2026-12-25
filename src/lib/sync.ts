"use client";

import { applySyncedState, setLastSyncAt } from "./store";
import type { Polish, SavedLayout, ServerPolishMeta, ServerStoreData, Settings } from "./types";

export interface SyncStateInput {
  polishes: Polish[];
  settings: Settings;
  settingsUpdatedAt: number;
  layout: SavedLayout | null;
  layoutUpdatedAt: number;
  deleted: Record<string, number>;
}

export type ServerStatus =
  | {
      online: true;
      unauthorized?: false;
      exists: boolean;
      count: number;
      updatedAt: number | null;
      storage?: "postgres" | "file";
    }
  | { online: true; unauthorized: true }
  | { online: false };

export interface SyncStats {
  addedToServer: number;
  updatedOnServer: number;
  addedToClient: number;
  updatedOnClient: number;
  deleted: number;
}

interface GetSyncResponse {
  exists: boolean;
  data: ServerStoreData | null;
  photoIds: string[];
  storage?: "postgres" | "file";
}

interface PostSyncResponse {
  ok: true;
  merged: ServerStoreData;
  needUploadPhotoIds: string[];
  needDownloadPhotoIds: string[];
  stats: SyncStats;
}

const SYNC_TOKEN_KEY = "lakiery-sync-token";
const PHOTO_CONCURRENCY = 4;

export class SyncAuthError extends Error {
  constructor(message = "Brak autoryzacji – podaj hasło synchronizacji w Ustawieniach.") {
    super(message);
    this.name = "SyncAuthError";
  }
}

export function getSyncToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(SYNC_TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setSyncToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      localStorage.setItem(SYNC_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(SYNC_TOKEN_KEY);
    }
  } catch {}
}

async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getSyncToken();
  if (token) {
    headers.set("Authorization", `Bearer ${encodeURIComponent(token)}`);
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new SyncAuthError();
  }
  return res;
}

let chain: Promise<unknown> = Promise.resolve();

function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

async function runConcurrent<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  if (!items.length) return;
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await fn(current);
    }
  });
  await Promise.all(workers);
}

function toServerMeta(p: Polish): ServerPolishMeta {
  const { photo, ...rest } = p;
  return { ...rest, hasPhoto: !!photo };
}

function fromServerMeta(meta: ServerPolishMeta, photo: Blob | undefined): Polish {
  const copy = { ...meta };
  delete copy.hasPhoto;
  return photo ? { ...copy, photo } : copy;
}

export function toServerPayload(input: SyncStateInput): ServerStoreData {
  return {
    version: 1,
    updatedAt: Date.now(),
    settings: input.settings,
    settingsUpdatedAt: input.settingsUpdatedAt,
    layout: input.layout,
    layoutUpdatedAt: input.layoutUpdatedAt,
    polishes: input.polishes.map(toServerMeta),
    deleted: input.deleted,
  };
}

async function uploadPhoto(id: string, blob: Blob): Promise<void> {
  const res = await apiFetch(`/api/sync/photo/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": blob.type || "image/jpeg" },
    body: blob,
  });
  if (!res.ok) {
    throw new Error(`Błąd wysyłania zdjęcia (${res.status}).`);
  }
}

async function downloadPhoto(id: string): Promise<Blob | undefined> {
  const res = await apiFetch(`/api/sync/photo/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (res.status === 404) return undefined;
  if (!res.ok) {
    throw new Error(`Błąd pobierania zdjęcia (${res.status}).`);
  }
  return res.blob();
}

export async function fetchServerStatus(): Promise<ServerStatus> {
  try {
    const res = await apiFetch("/api/sync", { cache: "no-store" });
    if (!res.ok) return { online: false };
    const json = (await res.json()) as GetSyncResponse;
    return {
      online: true,
      exists: json.exists,
      count: json.data?.polishes.length ?? 0,
      updatedAt: json.data?.updatedAt ?? null,
      storage: json.storage,
    };
  } catch (err) {
    if (err instanceof SyncAuthError) {
      return { online: true, unauthorized: true };
    }
    return { online: false };
  }
}

async function pushToServerInner(
  input: SyncStateInput,
  onProgress?: (label: string) => void,
): Promise<{ polishesCount: number; photosUploaded: number }> {
  onProgress?.("Wysyłanie danych na serwer…");
  const payload = toServerPayload(input);
  const res = await apiFetch("/api/sync", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Nie udało się zapisać danych na serwerze (${res.status}).`);
  }

  const withPhotos = input.polishes.filter((p): p is Polish & { photo: Blob } => !!p.photo);
  let done = 0;
  await runConcurrent(withPhotos, PHOTO_CONCURRENCY, async (p) => {
    await uploadPhoto(p.id, p.photo);
    done++;
    onProgress?.(`Wysyłanie zdjęć (${done}/${withPhotos.length})…`);
  });

  setLastSyncAt(Date.now());
  return { polishesCount: input.polishes.length, photosUploaded: done };
}

export function pushToServer(
  input: SyncStateInput,
  onProgress?: (label: string) => void,
): Promise<{ polishesCount: number; photosUploaded: number }> {
  return runExclusive(() => pushToServerInner(input, onProgress));
}

async function pullFromServerInner(
  localPolishes: Polish[],
  onProgress?: (label: string) => void,
): Promise<{ polishesCount: number; photosDownloaded: number }> {
  onProgress?.("Pobieranie danych z serwera…");
  const res = await apiFetch("/api/sync", { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Nie udało się pobrać danych z serwera (${res.status}).`);
  }
  const json = (await res.json()) as GetSyncResponse;
  if (!json.exists || !json.data) {
    throw new Error("Na serwerze nie ma jeszcze zapisanych danych.");
  }

  const serverData = json.data;
  const localMap = new Map(localPolishes.map((p) => [p.id, p]));
  const photoMap = new Map<string, Blob>();
  const toDownload: ServerPolishMeta[] = [];

  for (const meta of serverData.polishes) {
    if (!meta.hasPhoto) continue;
    const local = localMap.get(meta.id);
    if (local?.photo && local.updatedAt === meta.updatedAt) {
      photoMap.set(meta.id, local.photo);
    } else {
      toDownload.push(meta);
    }
  }

  let done = 0;
  await runConcurrent(toDownload, PHOTO_CONCURRENCY, async (meta) => {
    const blob = await downloadPhoto(meta.id);
    if (blob) photoMap.set(meta.id, blob);
    done++;
    onProgress?.(`Pobieranie zdjęć (${done}/${toDownload.length})…`);
  });

  const mergedPolishes = serverData.polishes.map((meta) => fromServerMeta(meta, photoMap.get(meta.id)));
  const syncedAt = Date.now();
  await applySyncedState({
    polishes: mergedPolishes,
    settings: serverData.settings,
    settingsUpdatedAt: serverData.settingsUpdatedAt,
    layout: serverData.layout,
    layoutUpdatedAt: serverData.layoutUpdatedAt,
    deleted: serverData.deleted,
    syncedAt,
  });

  return { polishesCount: mergedPolishes.length, photosDownloaded: done };
}

export function pullFromServer(
  localPolishes: Polish[],
  onProgress?: (label: string) => void,
): Promise<{ polishesCount: number; photosDownloaded: number }> {
  return runExclusive(() => pullFromServerInner(localPolishes, onProgress));
}

export interface SyncWithServerResult {
  stats: SyncStats;
  photosUploaded: number;
  photosDownloaded: number;
  applied: boolean;
}

async function syncWithServerInner(
  input: SyncStateInput,
  onProgress?: (label: string) => void,
  options?: { shouldApply?: () => boolean },
): Promise<SyncWithServerResult> {
  onProgress?.("Synchronizowanie danych…");
  const payload = toServerPayload(input);
  const res = await apiFetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Synchronizacja nie powiodła się (${res.status}).`);
  }

  const { merged, needUploadPhotoIds, needDownloadPhotoIds, stats } = (await res.json()) as PostSyncResponse;
  const localMap = new Map(input.polishes.map((p) => [p.id, p]));

  const uploadItems = needUploadPhotoIds
    .map((id) => localMap.get(id))
    .filter((p): p is Polish & { photo: Blob } => !!p?.photo);

  let uploaded = 0;
  await runConcurrent(uploadItems, PHOTO_CONCURRENCY, async (p) => {
    await uploadPhoto(p.id, p.photo);
    uploaded++;
    onProgress?.(`Wysyłanie zdjęć (${uploaded}/${uploadItems.length})…`);
  });

  const downloadItems = needDownloadPhotoIds.filter((id) => {
    const local = localMap.get(id);
    const meta = merged.polishes.find((m) => m.id === id);
    return !(local?.photo && meta && local.updatedAt === meta.updatedAt);
  });

  const downloadedPhotos = new Map<string, Blob>();
  let downloaded = 0;
  await runConcurrent(downloadItems, PHOTO_CONCURRENCY, async (id) => {
    const blob = await downloadPhoto(id);
    if (blob) downloadedPhotos.set(id, blob);
    downloaded++;
    onProgress?.(`Pobieranie zdjęć (${downloaded}/${downloadItems.length})…`);
  });

  if (options?.shouldApply?.() === false) {
    return { stats, photosUploaded: uploaded, photosDownloaded: downloaded, applied: false };
  }

  const finalPolishes = merged.polishes.map((meta) => {
    if (!meta.hasPhoto) return fromServerMeta(meta, undefined);
    const photo = downloadedPhotos.get(meta.id) ?? localMap.get(meta.id)?.photo;
    return fromServerMeta(meta, photo);
  });

  const syncedAt = Date.now();
  await applySyncedState({
    polishes: finalPolishes,
    settings: merged.settings,
    settingsUpdatedAt: merged.settingsUpdatedAt,
    layout: merged.layout,
    layoutUpdatedAt: merged.layoutUpdatedAt,
    deleted: merged.deleted,
    syncedAt,
  });

  return { stats, photosUploaded: uploaded, photosDownloaded: downloaded, applied: true };
}

export function syncWithServer(
  input: SyncStateInput,
  onProgress?: (label: string) => void,
  options?: { shouldApply?: () => boolean },
): Promise<SyncWithServerResult> {
  return runExclusive(() => syncWithServerInner(input, onProgress, options));
}
