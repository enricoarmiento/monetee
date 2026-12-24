// Accesso alla pagina /admin. Il repository è pubblico: qui c'è solo l'impronta
// SHA-256 di una password casuale lunga, da cui non si può risalire alla password.
import { isCode, type AdminStats } from "../shared.ts";

const USER = "admin";
const PASSWORD_SHA256 = "480c57e6b4d2219859a7a7d81e1584cfdb5be099acfcc6c07fd0d8ee8958442c";
const COOKIE = "spiccy_admin";
const COOKIE_FLAGS = "Path=/api/admin; HttpOnly; Secure; SameSite=Strict";

async function isPassword(value: unknown): Promise<boolean> {
  if (typeof value !== "string" || value.length > 100) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") === PASSWORD_SHA256;
}

const reply = (body: unknown, status = 200, cookie?: string) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...(cookie ? { "set-cookie": `${COOKIE}=${cookie}; ${COOKIE_FLAGS}` } : {}) },
  });

export async function handleAdmin(request: Request, stats: () => Promise<AdminStats>, remove: (code: string) => Promise<void>): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/admin/login" && request.method === "POST") {
    const body: any = await request.json().catch(() => null);
    const user = typeof body?.user === "string" ? body.user.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password.trim() : "";
    if (user !== USER || !(await isPassword(password))) return reply({ ok: false }, 401);
    return reply({ ok: true, stats: await stats() }, 200, `${password}; Max-Age=2592000`);
  }
  if (pathname === "/api/admin/logout" && request.method === "POST") return reply({ ok: true }, 200, "; Max-Age=0");
  const isStats = pathname === "/api/admin/stats" && request.method === "GET";
  const isDelete = pathname === "/api/admin/delete" && request.method === "POST";
  if (isStats || isDelete) {
    const cookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`))?.[1];
    if (!(await isPassword(cookie))) return reply({ ok: false }, 401);
    if (isDelete) {
      const body: any = await request.json().catch(() => null);
      if (typeof body?.code !== "string" || !isCode(body.code)) return reply({ ok: false }, 400);
      await remove(body.code);
    }
    return reply({ ok: true, stats: await stats() });
  }
  return reply({ ok: false }, 404);
}
