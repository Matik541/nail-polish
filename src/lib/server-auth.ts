import { createHash, timingSafeEqual } from "node:crypto";

const NO_STORE = { "Cache-Control": "no-store" };

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function isAuthorized(request: Request): boolean {
  const expected = process.env.SYNC_TOKEN;
  if (!expected) return true;

  const header = request.headers.get("authorization");
  if (!header) return false;

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;

  let provided: string;
  try {
    provided = decodeURIComponent(match[1].trim());
  } catch {
    return false;
  }

  return timingSafeEqual(sha256(provided), sha256(expected));
}

export function unauthorizedResponse(): Response {
  return Response.json(
    { error: "Brak autoryzacji – podaj hasło synchronizacji w Ustawieniach." },
    { status: 401, headers: NO_STORE },
  );
}
