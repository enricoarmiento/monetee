// Un Durable Object per tavolo: le richieste vengono eseguite una alla volta,
// quindi due tocchi simultanei non possono mai falsare i conti.
import { DurableObject } from "cloudflare:workers";
import { CODE_ALPHABET, CODE_LENGTH, isCode, normalizeCode, type Action, type AdminStats, type Result, type TableSummary } from "../shared.ts";
import { handleAdmin } from "./admin.ts";
import { gameById } from "../games.ts";
import { act, join, newTable, publicView, RuleError, upgrade, type Join, type Table } from "./rules.ts";

const TTL = 30 * 24 * 60 * 60 * 1000; // un tavolo fermo da 30 giorni si cancella
const MAX_BODY = 4096;
const REGISTRY = "@registro"; // istanza speciale: l'elenco dei tavoli per la pagina admin
const REGISTRY_MAX = 2000;
const DAY = 24 * 60 * 60 * 1000;
const NOT_FOUND: Result = { ok: false, code: "not_found", message: "Questo tavolo non esiste." };

type ActRequest = { id?: unknown; token?: unknown; op?: unknown; action?: Action };

export class Rooms extends DurableObject {
  private table: Table | null = null;
  private reported = { key: "", at: 0 };

  constructor(ctx: any, env: any) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get("table");
      this.table = saved ? upgrade(saved) : null;
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async create(code: string): Promise<boolean> {
    if (this.table) return false;
    await this.commit(newTable(code));
    return true;
  }

  async read(): Promise<Result> {
    return this.table ? { ok: true, state: publicView(this.table, this.online()) } : NOT_FOUND;
  }

  async join(req: Join): Promise<Result> {
    return this.change((t) => {
      const online = this.online();
      return join(t, req, crypto.randomUUID().slice(0, 8), (id) => online.has(id), Date.now()).id;
    });
  }

  async act(req: ActRequest): Promise<Result> {
    return this.change((t) => {
      const me = t.players.find((p) => p.id === req.id && p.token === req.token);
      if (!me) throw new RuleError("Il tuo posto è stato ripreso da un altro telefono.", "no_seat");
      if (typeof req.op !== "string" || req.op.length > 64 || !req.action) {
        throw new RuleError("Richiesta non valida.", "bad_request");
      }
      if (me.ops.includes(req.op)) return me.id;
      if (me.left) throw new RuleError("Hai lasciato il tavolo.", "no_seat");
      act(t, me, req.action, Date.now());
      me.ops = [...me.ops, req.op].slice(-30);
      return me.id;
    });
  }

  async fetch(): Promise<Response> {
    if (!this.table) return new Response(null, { status: 404 });
    const [client, server] = Object.values(new WebSocketPair());
    (this.ctx as any).acceptWebSocket(server);
    server.send(this.snapshot());
    return new Response(null, { status: 101, webSocket: client } as any);
  }

  async webSocketMessage(ws: any, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 500) return;
    try {
      const { id, token } = JSON.parse(raw);
      const me = this.table?.players.find((p) => p.id === id && p.token === token);
      if (!me) return;
      ws.serializeAttachment({ id });
      this.broadcast();
    } catch {
      // messaggio non valido: ignorato
    }
  }

  async webSocketClose(ws: any) {
    try {
      ws.close();
    } catch {
      // già chiuso
    }
    this.broadcast(ws);
  }

  async webSocketError(ws: any) {
    this.broadcast(ws);
  }

  // --- Registro (solo nell'istanza REGISTRY) ---

  async record(summary: TableSummary) {
    const old: TableSummary | undefined = await this.ctx.storage.get("t:" + summary.code);
    await this.ctx.storage.put("t:" + summary.code, { ...summary, created: old?.created ?? summary.created });
    if (!old) {
      const all = await this.summaries();
      const extra = all.slice(REGISTRY_MAX).map((t) => "t:" + t.code);
      for (const key of extra) await this.ctx.storage.delete(key);
    }
  }

  async summaries(): Promise<TableSummary[]> {
    const all: Map<string, TableSummary> = await this.ctx.storage.list({ prefix: "t:" });
    return [...all.values()].sort((a, b) => b.last - a.last);
  }

  /** Aggiorna il registro quando cambia qualcosa di rilevante, senza mai rallentare il gioco. */
  private report(t: Table) {
    const now = Date.now();
    const key = `${t.hand}|${t.wins}|${t.players.length}`;
    if (!t.players.length || (key === this.reported.key && now - this.reported.at < 60_000)) return;
    this.reported = { key, at: now };
    const summary: TableSummary = {
      code: t.code,
      created: t.log.length ? t.log[t.log.length - 1].t : now,
      last: now,
      hands: t.wins,
      names: t.players.map((p) => p.name),
      game: gameById(t.game).name,
    };
    this.ctx.waitUntil(
      this.env.ROOMS.get(this.env.ROOMS.idFromName(REGISTRY)).record(summary).catch((e: unknown) => console.error(e)),
    );
  }

  async forget(code: string) {
    await this.ctx.storage.delete("t:" + code);
  }

  async alarm() {
    await this.destroy();
  }

  async destroy() {
    for (const ws of (this.ctx as any).getWebSockets()) ws.close(1000, "expired");
    this.table = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** Applica la modifica su una copia: se una regola la rifiuta non cambia nulla. */
  private async change(fn: (t: Table) => string): Promise<Result> {
    if (!this.table) return NOT_FOUND;
    const draft = structuredClone(this.table);
    let id: string;
    try {
      id = fn(draft);
    } catch (e) {
      if (e instanceof RuleError) return { ok: false, code: e.code, message: e.message };
      throw e;
    }
    draft.v++;
    await this.commit(draft);
    this.broadcast();
    this.report(draft);
    return { ok: true, id, state: publicView(draft, this.online()) };
  }

  private async commit(table: Table) {
    this.table = table;
    await Promise.all([this.ctx.storage.put("table", table), this.ctx.storage.setAlarm(Date.now() + TTL)]);
  }

  private online(except?: unknown): Set<string> {
    const ids = new Set<string>();
    for (const ws of (this.ctx as any).getWebSockets()) {
      const id = ws !== except && ws.readyState === 1 && ws.deserializeAttachment()?.id;
      if (id) ids.add(id);
    }
    return ids;
  }

  private snapshot(except?: unknown): string {
    return JSON.stringify(publicView(this.table!, this.online(except)));
  }

  private broadcast(except?: unknown) {
    if (!this.table) return;
    const message = this.snapshot(except);
    for (const ws of (this.ctx as any).getWebSockets()) {
      if (ws === except) continue;
      try {
        ws.send(message);
      } catch {
        // connessione caduta: il telefono si ricollega da solo
      }
    }
  }
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });

/** Tutti i tavoli, con i collegati in questo momento per quelli attivi nell'ultimo giorno. */
async function adminStats(env: any): Promise<AdminStats> {
  const room = (name: string) => env.ROOMS.get(env.ROOMS.idFromName(name));
  const all: TableSummary[] = await room(REGISTRY).summaries();
  const recent = all.filter((t) => Date.now() - t.last < DAY).slice(0, 40);
  const online = new Map<string, number>();
  await Promise.all(
    recent.map(async (t) => {
      const res: Result = await room(t.code).read();
      if (res.ok) online.set(t.code, res.state.players.filter((p) => p.online).length);
    }),
  );
  return { tables: all.map((t) => ({ ...t, online: online.get(t.code) ?? 0 })) };
}

/** Cancella per sempre un tavolo, anche dall'elenco. */
async function removeTable(env: any, code: string) {
  await env.ROOMS.get(env.ROOMS.idFromName(code)).destroy();
  await env.ROOMS.get(env.ROOMS.idFromName(REGISTRY)).forget(code);
}

/** Gestisce /api/*; restituisce null per tutto il resto. */
export async function handleApi(request: Request, env: any): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/api/admin/")) return handleAdmin(request, () => adminStats(env), (code) => removeTable(env, code));
  if (!pathname.startsWith("/api/tables")) return null;
  const room = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

  if (pathname === "/api/tables" && request.method === "POST") {
    for (let i = 0; i < 8; i++) {
      const code = randomCode();
      if (await room(code).create(code)) return reply({ ok: true, code });
    }
    return reply({ ok: false, code: "busy", message: "Riprova tra un attimo." }, 503);
  }

  const match = pathname.match(/^\/api\/tables\/([^/]+)(?:\/(join|act|ws))?$/);
  const code = match ? normalizeCode(match[1]) : "";
  if (!match || !isCode(code)) return reply(NOT_FOUND, 404);
  const verb = match[2];

  if (verb === "ws") {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response(null, { status: 426 });
    return room(code).fetch(request);
  }
  if (!verb && request.method === "GET") return reply(await room(code).read());
  if (!verb || request.method !== "POST") return new Response(null, { status: 405 });

  const text = await request.text();
  let body: any = null;
  try {
    if (text.length <= MAX_BODY) body = JSON.parse(text);
  } catch {
    // gestito sotto
  }
  if (!body || typeof body !== "object") {
    return reply({ ok: false, code: "bad_request", message: "Richiesta non valida." }, 400);
  }
  return reply(await (verb === "join" ? room(code).join(body) : room(code).act(body)));
}
