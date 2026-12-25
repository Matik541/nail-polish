import { neon } from "@neondatabase/serverless";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ServerStoreData } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const PHOTOS_DIR = path.join(DATA_DIR, "photos");
const DB_PATH = path.join(DATA_DIR, "db.json");

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function storageKind(): "postgres" | "file" {
  return process.env.DATABASE_URL ? "postgres" : "file";
}

export function isValidId(id: string): boolean {
  return ID_RE.test(id);
}

function assertValidId(id: string): void {
  if (!isValidId(id)) {
    throw new Error("Nieprawidłowy identyfikator zdjęcia.");
  }
}

function assertFileStorageAllowed(): void {
  if (process.env.VERCEL && !process.env.DATABASE_URL) {
    throw new Error("Brak DATABASE_URL – na Vercelu potrzebna jest baza danych (Neon).");
  }
}

export function photoPath(id: string): string {
  assertValidId(id);
  return path.join(PHOTOS_DIR, `${id}.jpg`);
}

function isEnoent(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "ENOENT";
}

/* ------------------------------------------------------------------ */
/*  Backend: Neon Postgres                                             */
/* ------------------------------------------------------------------ */

type SqlClient = ReturnType<typeof neon>;
let sqlClient: SqlClient | null = null;
let schemaPromise: Promise<void> | null = null;

function getSql(): SqlClient {
  if (!sqlClient) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("Brak zmiennej środowiskowej DATABASE_URL.");
    }
    sqlClient = neon(url);
  }
  return sqlClient;
}

async function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS app_state (
          id integer PRIMARY KEY,
          data jsonb NOT NULL,
          updated_at bigint NOT NULL
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS photos (
          id text PRIMARY KEY,
          data text NOT NULL,
          updated_at bigint NOT NULL
        )
      `;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

/* ------------------------------------------------------------------ */
/*  Publiczne API                                                      */
/* ------------------------------------------------------------------ */

export async function readServerDb(): Promise<ServerStoreData | null> {
  if (storageKind() === "postgres") {
    await ensureSchema();
    const sql = getSql();
    const rows = (await sql`SELECT data FROM app_state WHERE id = 1`) as Array<{ data: ServerStoreData | string }>;
    const raw = rows[0]?.data;
    if (!raw) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as ServerStoreData) : raw;
  }

  assertFileStorageAllowed();
  try {
    const raw = await readFile(DB_PATH, "utf8");
    return JSON.parse(raw) as ServerStoreData;
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
}

export async function writeServerDb(data: ServerStoreData): Promise<void> {
  if (storageKind() === "postgres") {
    await ensureSchema();
    const sql = getSql();
    const payload = JSON.stringify(data);
    await sql`
      INSERT INTO app_state (id, data, updated_at)
      VALUES (1, ${payload}::jsonb, ${Date.now()})
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
    `;
    return;
  }

  assertFileStorageAllowed();
  await mkdir(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  await writeFile(tmpPath, JSON.stringify(data), "utf8");
  await rename(tmpPath, DB_PATH);
}

export async function readPhoto(id: string): Promise<Buffer | null> {
  assertValidId(id);
  if (storageKind() === "postgres") {
    await ensureSchema();
    const sql = getSql();
    const rows = (await sql`SELECT data FROM photos WHERE id = ${id}`) as Array<{ data: string }>;
    const raw = rows[0]?.data;
    return raw ? Buffer.from(raw, "base64") : null;
  }

  assertFileStorageAllowed();
  const filePath = photoPath(id);
  try {
    return await readFile(filePath);
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
}

export async function writePhoto(id: string, buf: Buffer): Promise<void> {
  assertValidId(id);
  if (storageKind() === "postgres") {
    await ensureSchema();
    const sql = getSql();
    const b64 = buf.toString("base64");
    await sql`
      INSERT INTO photos (id, data, updated_at)
      VALUES (${id}, ${b64}, ${Date.now()})
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
    `;
    return;
  }

  assertFileStorageAllowed();
  const filePath = photoPath(id);
  await mkdir(PHOTOS_DIR, { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  await writeFile(tmpPath, buf);
  await rename(tmpPath, filePath);
}

export async function deletePhoto(id: string): Promise<void> {
  assertValidId(id);
  if (storageKind() === "postgres") {
    await ensureSchema();
    const sql = getSql();
    await sql`DELETE FROM photos WHERE id = ${id}`;
    return;
  }

  assertFileStorageAllowed();
  const filePath = photoPath(id);
  try {
    await unlink(filePath);
  } catch (err) {
    if (!isEnoent(err)) throw err;
  }
}

export async function listPhotoIds(): Promise<Set<string>> {
  if (storageKind() === "postgres") {
    await ensureSchema();
    const sql = getSql();
    const rows = (await sql`SELECT id FROM photos`) as Array<{ id: string }>;
    const ids = new Set<string>();
    for (const row of rows) {
      if (isValidId(row.id)) ids.add(row.id);
    }
    return ids;
  }

  assertFileStorageAllowed();
  try {
    const entries = await readdir(PHOTOS_DIR);
    const ids = new Set<string>();
    for (const entry of entries) {
      if (entry.endsWith(".jpg")) {
        const id = entry.slice(0, -4);
        if (isValidId(id)) ids.add(id);
      }
    }
    return ids;
  } catch (err) {
    if (isEnoent(err)) return new Set();
    throw err;
  }
}
