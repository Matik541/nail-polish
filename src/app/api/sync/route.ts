import { connection } from "next/server";
import { isAuthorized, unauthorizedResponse } from "@/lib/server-auth";
import { deletePhoto, isValidId, listPhotoIds, readServerDb, storageKind, writeServerDb } from "@/lib/server-storage";
import type { ServerPolishMeta, ServerStoreData } from "@/lib/types";

const NO_STORE = { "Cache-Control": "no-store" };

function sanitizePolish(raw: ServerPolishMeta): ServerPolishMeta | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !isValidId(raw.id)) {
    return null;
  }
  const rest: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  delete rest.photo;
  return {
    ...(rest as ServerPolishMeta),
    hasPhoto: Boolean(raw.hasPhoto),
  };
}

function isValidPayload(body: unknown): body is ServerStoreData {
  if (!body || typeof body !== "object") return false;
  const b = body as Partial<ServerStoreData>;
  return Array.isArray(b.polishes) && !!b.settings && typeof b.settings === "object";
}

export async function GET(request: Request) {
  await connection();
  if (!isAuthorized(request)) return unauthorizedResponse();
  const data = await readServerDb();
  const photoIds = [...(await listPhotoIds())];
  return Response.json({ exists: !!data, data, photoIds, storage: storageKind() }, { headers: NO_STORE });
}

export async function PUT(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Nieprawidłowy format JSON." }, { status: 400 });
  }
  if (!isValidPayload(body)) {
    return Response.json({ error: "Brak wymaganych pól (polishes, settings)." }, { status: 400 });
  }

  const updatedAt = Date.now();
  const polishes = body.polishes.map(sanitizePolish).filter((p): p is ServerPolishMeta => p !== null);
  const keepPhotos = new Set(polishes.filter((p) => p.hasPhoto).map((p) => p.id));

  const next: ServerStoreData = {
    version: 1,
    updatedAt,
    settings: body.settings,
    settingsUpdatedAt: Number(body.settingsUpdatedAt) || updatedAt,
    layout: body.layout ?? null,
    layoutUpdatedAt: Number(body.layoutUpdatedAt) || 0,
    polishes,
    deleted: body.deleted && typeof body.deleted === "object" && !Array.isArray(body.deleted) ? body.deleted : {},
  };

  await writeServerDb(next);

  // Usuń osierocone zdjęcia z dysku
  const existingPhotos = await listPhotoIds();
  for (const id of existingPhotos) {
    if (!keepPhotos.has(id)) {
      await deletePhoto(id);
    }
  }

  return Response.json(
    { ok: true, updatedAt, existingPhotoIds: [...(await listPhotoIds())] },
    { headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Nieprawidłowy format JSON." }, { status: 400 });
  }
  if (!isValidPayload(body)) {
    return Response.json({ error: "Brak wymaganych pól (polishes, settings)." }, { status: 400 });
  }

  const server = await readServerDb();
  const serverPhotos = await listPhotoIds();

  const clientPolishes = body.polishes.map(sanitizePolish).filter((p): p is ServerPolishMeta => p !== null);
  const serverPolishes = (server?.polishes ?? []).map(sanitizePolish).filter((p): p is ServerPolishMeta => p !== null);

  const clientDeleted = body.deleted && typeof body.deleted === "object" && !Array.isArray(body.deleted) ? body.deleted : {};
  const serverDeleted = server?.deleted ?? {};

  const clientMap = new Map(clientPolishes.map((p) => [p.id, p]));
  const serverMap = new Map(serverPolishes.map((p) => [p.id, p]));

  const allIds = new Set<string>([
    ...clientMap.keys(),
    ...serverMap.keys(),
    ...Object.keys(clientDeleted),
    ...Object.keys(serverDeleted),
  ]);

  const mergedPolishes: ServerPolishMeta[] = [];
  const mergedDeleted: Record<string, number> = {};
  const needUploadPhotoIds: string[] = [];
  const needDownloadPhotoIds: string[] = [];

  const stats = {
    addedToServer: 0,
    updatedOnServer: 0,
    addedToClient: 0,
    updatedOnClient: 0,
    deleted: 0,
  };

  for (const id of allIds) {
    if (!isValidId(id)) continue;
    const c = clientMap.get(id);
    const s = serverMap.get(id);
    const delTs = Math.max(Number(clientDeleted[id]) || 0, Number(serverDeleted[id]) || 0);
    const cTs = c?.updatedAt ?? 0;
    const sTs = s?.updatedAt ?? 0;

    if (delTs > cTs && delTs > sTs) {
      mergedDeleted[id] = delTs;
      if (serverPhotos.has(id)) {
        await deletePhoto(id);
      }
      stats.deleted++;
      continue;
    }

    if (c && (!s || cTs >= sTs)) {
      mergedPolishes.push(c);
      if (!s) stats.addedToServer++;
      else if (cTs > sTs) stats.updatedOnServer++;

      if (c.hasPhoto && (!serverPhotos.has(id) || cTs > sTs)) {
        needUploadPhotoIds.push(id);
      } else if (!c.hasPhoto && serverPhotos.has(id)) {
        await deletePhoto(id);
      }
    } else if (s) {
      mergedPolishes.push(s);
      if (!c) stats.addedToClient++;
      else stats.updatedOnClient++;

      if (s.hasPhoto && serverPhotos.has(id)) {
        needDownloadPhotoIds.push(id);
      }
    }
  }

  const clientSettingsTs = Number(body.settingsUpdatedAt) || 0;
  const serverSettingsTs = server?.settingsUpdatedAt ?? 0;
  const useClientSettings = !server || clientSettingsTs >= serverSettingsTs;

  const clientLayoutTs = Number(body.layoutUpdatedAt) || 0;
  const serverLayoutTs = server?.layoutUpdatedAt ?? 0;
  const clientLayout = body.layout ?? null;
  const serverLayout = server?.layout ?? null;
  const useClientLayout =
    !server ||
    clientLayoutTs > serverLayoutTs ||
    (clientLayoutTs === serverLayoutTs && (clientLayout !== null || serverLayout === null));

  const merged: ServerStoreData = {
    version: 1,
    updatedAt: Date.now(),
    settings: useClientSettings ? body.settings : server.settings,
    settingsUpdatedAt: useClientSettings ? clientSettingsTs : serverSettingsTs,
    layout: useClientLayout ? clientLayout : serverLayout,
    layoutUpdatedAt: useClientLayout ? clientLayoutTs : serverLayoutTs,
    polishes: mergedPolishes,
    deleted: mergedDeleted,
  };

  await writeServerDb(merged);

  return Response.json(
    { ok: true, merged, needUploadPhotoIds, needDownloadPhotoIds, stats },
    { headers: NO_STORE },
  );
}
