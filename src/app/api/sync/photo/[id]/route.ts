import { connection } from "next/server";
import { isAuthorized, unauthorizedResponse } from "@/lib/server-auth";
import { deletePhoto, isValidId, readPhoto, writePhoto } from "@/lib/server-storage";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request, ctx: RouteContext<"/api/sync/photo/[id]">) {
  await connection();
  if (!isAuthorized(request)) return unauthorizedResponse();
  const { id } = await ctx.params;
  if (!isValidId(id)) {
    return Response.json({ error: "Nieprawidłowy identyfikator." }, { status: 400 });
  }
  const buf = await readPhoto(id);
  if (!buf) {
    return Response.json({ error: "Brak zdjęcia." }, { status: 404 });
  }
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "image/jpeg", ...NO_STORE },
  });
}

export async function PUT(request: Request, ctx: RouteContext<"/api/sync/photo/[id]">) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  const { id } = await ctx.params;
  if (!isValidId(id)) {
    return Response.json({ error: "Nieprawidłowy identyfikator." }, { status: 400 });
  }
  const lenHeader = request.headers.get("content-length");
  if (lenHeader && Number(lenHeader) > MAX_PHOTO_BYTES) {
    return Response.json({ error: "Zdjęcie jest za duże (maks. 4 MB)." }, { status: 413 });
  }
  const ab = await request.arrayBuffer();
  if (ab.byteLength > MAX_PHOTO_BYTES) {
    return Response.json({ error: "Zdjęcie jest za duże (maks. 4 MB)." }, { status: 413 });
  }
  await writePhoto(id, Buffer.from(ab));
  return Response.json({ ok: true }, { headers: NO_STORE });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/sync/photo/[id]">) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  const { id } = await ctx.params;
  if (!isValidId(id)) {
    return Response.json({ error: "Nieprawidłowy identyfikator." }, { status: 400 });
  }
  await deletePhoto(id);
  return Response.json({ ok: true }, { headers: NO_STORE });
}
