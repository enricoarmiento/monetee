// Le regole del tavolo: funzioni pure, senza rete né storage.
// Invariante: portafogli + puntate di tutti = soldi messi da tutti.
import { MAX_AMOUNT, NAME_MAX, sum, type Action, type LogEntry, type PublicTable } from "../shared.ts";

export type Player = {
  id: string;
  token: string;
  name: string;
  balance: number;
  put: number;
  bets: number[];
  out: boolean;
  left: boolean;
  /** Ultime operazioni già applicate: rende sicuri i reinvii quando cade la rete. */
  ops: string[];
};

export type Table = {
  code: string;
  v: number;
  hand: number;
  /** Mani concluse, senza contare le vincite annullate. */
  wins?: number;
  players: Player[];
  lastWin: {
    amount: number;
    payouts: { id: string; amount: number }[];
    seats: { id: string; bets: number[]; out: boolean }[];
  } | null;
  log: LogEntry[];
};

export class RuleError extends Error {
  code: string;
  constructor(message: string, code = "rule") {
    super(message);
    this.code = code;
  }
}

const MAX_PLAYERS = 30;
const LOG_SIZE = 60;
const MAX_BETS = 200;

export const newTable = (code: string): Table => ({ code, v: 1, hand: 1, players: [], lastWin: null, log: [] });

export const pot = (t: Table) => sum(t.players.flatMap((p) => p.bets));

function note(t: Table, entry: LogEntry) {
  t.log = [entry, ...t.log].slice(0, LOG_SIZE);
}

function checkAmount(n: unknown): number {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0 || n > MAX_AMOUNT) {
    throw new RuleError("Scrivi un importo valido.");
  }
  return n;
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase("it") === b.toLocaleLowerCase("it");

export type Join = { name: unknown; wallet: unknown; token: unknown; reclaim?: unknown };

export function join(t: Table, req: Join, newId: string, isOnline: (id: string) => boolean, now: number): Player {
  if (typeof req.token !== "string" || req.token.length < 20 || req.token.length > 64) {
    throw new RuleError("Richiesta non valida.", "bad_request");
  }
  const already = t.players.find((p) => p.token === req.token);
  if (already) {
    if (already.left) {
      already.left = false;
      note(t, { t: now, type: "back", who: already.name });
    }
    return already;
  }

  const name = typeof req.name === "string" ? req.name.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > NAME_MAX) throw new RuleError("Scrivi il tuo nome.");

  const seat = t.players.find((p) => sameName(p.name, name));
  if (seat) {
    if (isOnline(seat.id)) throw new RuleError(`C'è già ${seat.name} al tavolo. Scegli un altro nome.`, "name_taken");
    if (req.reclaim !== true) throw new RuleError(`${seat.name} è già stato a questo tavolo.`, "reclaim");
    seat.token = req.token;
    seat.left = false;
    note(t, { t: now, type: "back", who: seat.name });
    return seat;
  }

  if (t.players.length >= MAX_PLAYERS) throw new RuleError("Il tavolo è pieno.");
  const wallet = checkAmount(req.wallet);
  const player: Player = {
    id: newId, token: req.token, name, balance: wallet, put: wallet, bets: [], out: false, left: false, ops: [],
  };
  t.players.push(player);
  note(t, { t: now, type: "join", who: name, amount: wallet });
  return player;
}

export function act(t: Table, me: Player, a: Action, now: number): void {
  const who = me.name;
  if ("hand" in a && a.hand !== t.hand) throw new RuleError("Questa mano è appena finita.", "stale");

  switch (a.type) {
    case "bet": {
      const amount = checkAmount(a.amount);
      if (me.out) throw new RuleError("Sei fuori da questa mano.");
      if (amount > me.balance) throw new RuleError("Non hai abbastanza soldi nel portafogli.");
      if (me.bets.length >= MAX_BETS) throw new RuleError("Troppe puntate in questa mano.");
      me.balance -= amount;
      me.bets.push(amount);
      t.lastWin = null;
      return note(t, { t: now, type: "bet", who, amount });
    }
    case "unbet": {
      const amount = me.bets.pop();
      if (amount === undefined) throw new RuleError("Non hai puntate da riprendere.");
      me.balance += amount;
      if (pot(t) === 0) for (const p of t.players) p.out = false;
      return note(t, { t: now, type: "unbet", who, amount });
    }
    case "lose": {
      if (pot(t) === 0) throw new RuleError("Non c'è ancora niente sul tavolo.");
      if (me.out) return;
      me.out = true;
      return note(t, { t: now, type: "lose", who });
    }
    case "unlose": {
      if (!me.out) return;
      me.out = false;
      return note(t, { t: now, type: "unlose", who });
    }
    case "win": {
      const total = pot(t);
      if (total === 0) throw new RuleError("Non c'è ancora niente sul tavolo.");
      const ids = [...new Set([me.id, ...(Array.isArray(a.with) ? a.with : [])])];
      const winners = ids.map((id) => {
        const p = t.players.find((x) => x.id === id && !x.left);
        if (!p) throw new RuleError("Uno dei giocatori non è più al tavolo.");
        return p;
      });
      const share = Math.floor(total / winners.length);
      const extra = total - share * winners.length; // centesimi che avanzano
      const payouts = winners.map((p, i) => ({ id: p.id, amount: share + (i < extra ? 1 : 0) }));
      t.lastWin = {
        amount: total,
        payouts,
        seats: t.players.map((p) => ({ id: p.id, bets: p.bets, out: p.out })),
      };
      for (const p of t.players) {
        p.bets = [];
        p.out = false;
      }
      winners.forEach((p, i) => (p.balance += payouts[i].amount));
      t.wins = (t.wins ?? t.hand - 1) + 1;
      t.hand++;
      return note(t, {
        t: now, type: "win", who, amount: total,
        ...(winners.length > 1 ? { names: winners.map((p) => p.name) } : {}),
      });
    }
    case "undoWin": {
      const w = t.lastWin;
      if (!w || pot(t) > 0) throw new RuleError("Non si può più annullare: la nuova mano è iniziata.");
      const byId = (id: string) => t.players.find((p) => p.id === id)!;
      if (w.payouts.some((x) => byId(x.id).balance < x.amount)) {
        throw new RuleError("Chi ha vinto ha già tolto i soldi dal portafogli.");
      }
      for (const x of w.payouts) byId(x.id).balance -= x.amount;
      for (const s of w.seats) Object.assign(byId(s.id), { bets: s.bets, out: s.out });
      t.lastWin = null;
      t.wins = Math.max(0, (t.wins ?? t.hand - 1) - 1);
      t.hand++;
      return note(t, { t: now, type: "undoWin", who, amount: w.amount });
    }
    case "wallet": {
      const size = checkAmount(Math.abs(a.delta));
      const delta = a.delta < 0 ? -size : size;
      if (me.balance + delta < 0) throw new RuleError("Non hai così tanto nel portafogli.");
      if (me.balance + delta > MAX_AMOUNT) throw new RuleError("Importo troppo alto.");
      me.balance += delta;
      me.put += delta;
      return note(t, { t: now, type: "wallet", who, amount: delta });
    }
    case "leave": {
      if (me.left) return;
      me.left = true;
      return note(t, { t: now, type: "leave", who, amount: me.balance });
    }
    default:
      throw new RuleError("Richiesta non valida.", "bad_request");
  }
}

/** Quello che vedono tutti: mai i token. */
export function publicView(t: Table, online: Set<string>): PublicTable {
  const name = (id: string) => t.players.find((p) => p.id === id)?.name ?? "?";
  return {
    code: t.code,
    v: t.v,
    hand: t.hand,
    players: t.players.map(({ id, name, balance, put, bets, out, left }) => ({
      id, name, balance, put, bets, out, left, online: online.has(id),
    })),
    lastWin: t.lastWin && { amount: t.lastWin.amount, names: t.lastWin.payouts.map((x) => name(x.id)) },
    log: t.log,
  };
}
