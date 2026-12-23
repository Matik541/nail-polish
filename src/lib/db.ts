/**
 * Warstwa danych – IndexedDB w przeglądarce.
 * Celowo ukryta za prostym interfejsem (PolishRepository), żeby w przyszłości
 * można było podmienić ją na chmurę (np. Supabase / Firebase) bez zmian w UI.
 */
import type { Polish } from "./types";

export interface PolishRepository {
  getAll(): Promise<Polish[]>;
  put(p: Polish): Promise<void>;
  putMany(list: Polish[]): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = "lakiery-db";
const DB_VERSION = 1;
const STORE = "polishes";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        const req = fn(store);
        let result: T;
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const indexedDbRepository: PolishRepository = {
  getAll: () => tx<Polish[]>("readonly", (s) => s.getAll() as IDBRequest<Polish[]>),
  put: (p) => tx<void>("readwrite", (s) => void s.put(p)),
  putMany: (list) =>
    tx<void>("readwrite", (s) => {
      for (const p of list) s.put(p);
    }),
  remove: (id) => tx<void>("readwrite", (s) => void s.delete(id)),
  clear: () => tx<void>("readwrite", (s) => void s.clear()),
};

export const repo: PolishRepository = indexedDbRepository;
