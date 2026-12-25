import { neon } from "@neondatabase/serverless";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Brak zmiennej środowiskowej DATABASE_URL. Ustaw ją w .env.local lub w środowisku.");
  process.exit(1);
}

const sql = neon(databaseUrl);
const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "db.json");
const photosDir = path.join(dataDir, "photos");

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

let polishesCount = 0;
try {
  const raw = await readFile(dbPath, "utf8");
  const parsed = JSON.parse(raw);
  polishesCount = Array.isArray(parsed?.polishes) ? parsed.polishes.length : 0;
  const payload = JSON.stringify(parsed);
  await sql`
    INSERT INTO app_state (id, data, updated_at)
    VALUES (1, ${payload}::jsonb, ${Date.now()})
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
  `;
} catch (err) {
  if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
    console.warn("Nie znaleziono pliku data/db.json – pomijam migrację stanu aplikacji.");
  } else {
    throw err;
  }
}

let photosCount = 0;
try {
  const entries = await readdir(photosDir);
  for (const entry of entries) {
    if (!entry.endsWith(".jpg")) continue;
    const id = entry.slice(0, -4);
    if (!ID_RE.test(id)) continue;
    const buf = await readFile(path.join(photosDir, entry));
    const b64 = buf.toString("base64");
    await sql`
      INSERT INTO photos (id, data, updated_at)
      VALUES (${id}, ${b64}, ${Date.now()})
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
    `;
    photosCount++;
  }
} catch (err) {
  if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
    console.warn("Nie znaleziono folderu data/photos – pomijam migrację zdjęć.");
  } else {
    throw err;
  }
}

console.log(`Zakończono migrację: ${polishesCount} lakierów, ${photosCount} zdjęć.`);
