import type { Race } from "./games.ts";
// Tutti gli importi sono interi, in centesimi: niente errori di arrotondamento.

export const MAX_AMOUNT = 1_000_000_000;
export const NAME_MAX = 20;
export const CODE_LENGTH = 5;
/** Senza caratteri che si confondono a voce o a occhio (0/O, 1/I/L, ...). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export type Action =
  | { type: "bet"; hand: number; amount: number; horse?: number }
  | { type: "unbet"; hand: number }
  | { type: "lose"; hand: number }
  | { type: "unlose"; hand: number }
  | { type: "win"; hand: number; with: string[] }
  | { type: "undoWin"; hand: number }
  | { type: "stand"; hand: number }
  | { type: "feed"; hand: number; amount: number }
  | { type: "answer"; hand: number; won: boolean; double?: boolean }
  | { type: "take"; hand: number; amount: number }
  | { type: "give"; hand: number; amount: number; to: string }
  | { type: "sweep"; hand: number; with: string[] }
  | { type: "settle"; hand: number; seats: { id: string; bet: number }[]; result: "win" | "lose" | "push"; pct?: number }
  | { type: "prize"; hand: number; key: string; with: string[] }
  | { type: "bestia"; hand: number; tricks: Record<string, number> }
  | { type: "share"; hand: number }
  | { type: "setup"; hand: number; game: string; stake: number; dealer: string | null; race?: Omit<Race, "closed"> }
  | { type: "gate"; hand: number; closed: boolean }
  | { type: "arrival"; hand: number; order: number[] }
  | { type: "wallet"; delta: number }
  | { type: "leave" };

export type LogEntry = {
  t: number;
  type: "join" | "back" | "bet" | "unbet" | "lose" | "unlose" | "win" | "undoWin" | "wallet" | "leave"
    | "stand" | "feed" | "ask" | "loses" | "wins" | "push" | "prize" | "bestia" | "share" | "give" | "gate" | "ungate" | "arrival" | "game" | "dealer" | "stake";
  who: string;
  amount?: number;
  /** Solo per i piatti divisi: tutti i vincitori. */
  names?: string[];
  /** Nome del gioco o del premio. */
  label?: string;
};

export type PublicPlayer = {
  id: string;
  name: string;
  balance: number;
  /** Quanto ha messo in tutto di tasca sua: serve per il bilancio della serata. */
  put: number;
  bets: number[];
  /** Nelle corse, il cavallo di ogni puntata in `bets`. */
  on: number[];
  /** Quote messe nel piatto e ancora riprendibili. */
  fed: number[];
  out: boolean;
  left: boolean;
  online: boolean;
};

export type PublicTable = {
  code: string;
  v: number;
  hand: number;
  players: PublicPlayer[];
  /** Ultimo risultato, ancora annullabile. */
  lastWin: { kind: "win" | "lose" | "push" | "prize" | "bestia" | "share" | "give" | "race"; names: string[]; amount: number; label?: string; gains?: { name: string; amount: number }[] } | null;
  /** null finché nessuno ha scelto: vale come gioco libero. */
  game: string | null;
  stake: number;
  dealer: string | null;
  plate: number;
  race: Race;
  round: { base: number; claimed: string[] } | null;
  log: LogEntry[];
};

export type Result = { ok: true; state: PublicTable; id?: string } | { ok: false; code: string; message: string };

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
}

export function isCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

/** "12,50", "12.5", "1.000" -> centesimi. null se non è un importo valido. */
export function parseMoney(raw: string): number | null {
  let s = raw.replace(/[\s€]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents <= MAX_AMOUNT ? cents : null;
}

/** 1250 -> "12,50", 1200 -> "12", 100000 -> "1.000" */
export function formatNumber(cents: number): string {
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  const rest = abs % 100;
  return (cents < 0 ? "−" : "") + whole + (rest ? "," + String(rest).padStart(2, "0") : "");
}

export const euro = (cents: number) => formatNumber(cents) + "\u00a0€";

/** I tagli dell'euro, in centesimi. */
export const COINS = [200, 100, 50, 20, 10, 5, 2, 1];
export const NOTES = [500, 1000, 2000, 5000, 10000, 20000, 50000];

/** Riassunto di un tavolo per la pagina admin. */
export type TableSummary = { code: string; created: number; last: number; hands: number; names: string[]; game?: string };
export type AdminStats = { tables: (TableSummary & { online: number })[] };
