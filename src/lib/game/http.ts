// Request plumbing shared by the game routes: identity, origin, size limits, errors.

import { createHmac, randomBytes } from "node:crypto";
import { GameError } from "./errors";

const COOKIE = "mm_uid";

export function readUid(req: Request): string | null {
  const match = (req.headers.get("cookie") ?? "").match(/(?:^|;\s*)mm_uid=([a-f0-9]{32})(?:;|$)/);
  return match?.[1] ?? null;
}

export function hashIp(req: Request): string {
  // Caddy appends the real client, so only the LAST entry can be trusted.
  const ip = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
  const salt = process.env.MEMEOSTAN_IP_SALT || process.env.ADMIN_KEY || "memeostan";
  return createHmac("sha256", salt).update(ip).digest("hex").slice(0, 32);
}

/** Browsers always label cross-site POSTs; refuse those. */
function assertSameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  let ok = !site || site === "same-origin" || site === "none";
  if (ok && origin !== null) {
    const allowed = [req.headers.get("host") ?? new URL(req.url).host];
    try {
      if (process.env.MEMEOSTAN_PUBLIC_URL) allowed.push(new URL(process.env.MEMEOSTAN_PUBLIC_URL).host);
      ok = allowed.includes(new URL(origin).host);
    } catch {
      ok = false;
    }
  }
  if (!ok) throw new GameError(403, "Cross-site request refused.");
}

async function readBody(req: Request, max: number): Promise<Buffer> {
  const tooBig = new GameError(413, "That is too big.");
  if (Number(req.headers.get("content-length")) > max) throw tooBig;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw tooBig;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new GameError(415, "Send JSON.");
  const raw = await readBody(req, 2048);
  try {
    const body = JSON.parse(raw.toString("utf8"));
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  throw new GameError(400, "Malformed request.");
}

export async function readForm(req: Request, max: number): Promise<FormData> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data")) throw new GameError(415, "Send a form.");
  const raw = await readBody(req, max);
  try {
    return await new Response(new Uint8Array(raw), { headers: { "content-type": type } }).formData();
  } catch {
    throw new GameError(400, "Malformed request.");
  }
}

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

export async function handle(run: () => Promise<Response | object>): Promise<Response> {
  try {
    const result = await run();
    return result instanceof Response ? result : reply(result);
  } catch (err) {
    if (err instanceof GameError) return reply({ error: err.message }, err.status);
    console.error(err);
    return reply({ error: "Something went wrong." }, 500);
  }
}

/** A write: same-origin only, and the identity cookie is made on first success. */
export function write(req: Request, run: (uid: string, ip: string) => Promise<object>): Promise<Response> {
  return handle(async () => {
    assertSameOrigin(req);
    const known = readUid(req);
    const uid = known ?? randomBytes(16).toString("hex");
    const body = await run(uid, hashIp(req));
    if (known) return reply(body);
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    return reply(body, 200, {
      "set-cookie": `${COOKIE}=${uid}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax${secure}`,
    });
  });
}
