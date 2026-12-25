import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ServerStoreData } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const PHOTOS_DIR = path.join(DATA_DIR, "photos");
const DB_PATH = path.join(DATA_DIR, "db.json");

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export function isValidId(id: string): boolean {
  return ID_RE.test(id);
}

export function photoPath(id: string): string {
  if (!isValidId(id)) {
    throw new Error("Nieprawidłowy identyfikator zdjęcia.");
  }
  return path.join(PHOTOS_DIR, `${id}.jpg`);
}

function isEnoent(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "ENOENT";
}

export async function readServerDb(): Promise<ServerStoreData | null> {
  try {
    const raw = await readFile(DB_PATH, "utf8");
    return JSON.parse(raw) as ServerStoreData;
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
}

export async function writeServerDb(data: ServerStoreData): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  await writeFile(tmpPath, JSON.stringify(data), "utf8");
  await rename(tmpPath, DB_PATH);
}

export async function readPhoto(id: string): Promise<Buffer | null> {
  const filePath = photoPath(id);
  try {
    return await readFile(filePath);
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
}

export async function writePhoto(id: string, buf: Buffer): Promise<void> {
  const filePath = photoPath(id);
  await mkdir(PHOTOS_DIR, { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  await writeFile(tmpPath, buf);
  await rename(tmpPath, filePath);
}

export async function deletePhoto(id: string): Promise<void> {
  const filePath = photoPath(id);
  try {
    await unlink(filePath);
  } catch (err) {
    if (!isEnoent(err)) throw err;
  }
}

export async function listPhotoIds(): Promise<Set<string>> {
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
