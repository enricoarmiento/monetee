// Le regole del tavolo: funzioni pure, senza rete né storage.
// Invariante: portafogli + puntate + piatto = soldi messi da tutti.
import { DEFAULT_RACE, GAMES, gameById, MAX_HORSES, MIN_HORSES, PLACES, prizeAmount, type Engine, type Race } from "../games.ts";
import { MAX_AMOUNT, NAME_MAX, sum, type Action, type LogEntry, type PublicTable } from "../shared.ts";

export type Player = {
  id: string;
  token: string;
  name: string;
  balance: number;
  put: number;
  bets: number[];
  on: number[];
  fed: number[];
  out: boolean;
  left: boolean;
  /** Ultime operazioni già applicate: rende sicuri i reinvii quando cade la rete. */
  ops: string[];
};

type Outcome = NonNullable<PublicTable["lastWin"]> & {
  /** Di quanto è cambiato ogni portafogli, e le puntate da rimettere se si annulla. */
  changes: { id: string; delta: number; bets?: number[]; on?: number[]; out?: boolean }[];
  plate: number;
  round: Table["round"];
  counted: number;
};

export type Table = {
  code: string;
  v: number;
  hand: number;
  /** Mani concluse, senza contare le vincite annullate. */
  wins: number;
  game: string | null;
  /** Quota, invito o puntata abituale: 0 se non decisa. */
  stake: number;
  dealer: string | null;
  /** Soldi comuni, non più riconducibili a un giocatore. */
  plate: number;
  race: Race;
  /** Premi già assegnati nel giro in corso. */
  round: { base: number; claimed: string[] } | null;
  players: Player[];
  lastWin: Outcome | null;
  log: LogEntry[];
};

/** Porta al formato attuale i tavoli salvati prima dei modelli di gioco. */
export function upgrade(t: any): Table {
  return {
    ...t,
    wins: t.wins ?? t.hand - 1,
    game: t.game ?? null,
    stake: t.stake ?? 0,
    dealer: t.dealer ?? null,
    plate: t.plate ?? 0,
    race: t.race ?? DEFAULT_RACE,
    round: t.round ?? null,
    players: t.players.map((p: any) => ({ ...p, on: p.on ?? [], fed: p.fed ?? [] })),
    lastWin: t.lastWin?.changes ? t.lastWin : null,
  };
}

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

export const newTable = (code: string): Table => ({
  code, v: 1, hand: 1, wins: 0, game: null, stake: 0, dealer: null, plate: 0, race: DEFAULT_RACE, round: null, players: [], lastWin: null, log: [],
});

/** Totale delle puntate aperte (il piatto comune è a parte). */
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
    id: newId, token: req.token, name, balance: wallet, put: wallet, bets: [], on: [], fed: [], out: false, left: false, ops: [],
  };
  t.players.push(player);
  note(t, { t: now, type: "join", who: name, amount: wallet });
  return player;
}

const active = (t: Table) => t.players.filter((p) => !p.left);

function seated(t: Table, id: unknown): Player {
  const p = active(t).find((x) => x.id === id);
  if (!p) throw new RuleError("Uno dei giocatori non è più al tavolo.");
  return p;
}

/** Io più quelli con cui divido, senza doppioni. */
function sharers(t: Table, me: Player, others: unknown): Player[] {
  return [...new Set([me.id, ...(Array.isArray(others) ? others : [])])].map((id) => seated(t, id));
}

/** Divide senza perdere centesimi: quelli che avanzano vanno ai primi. */
function split(total: number, among: Player[]) {
  const share = Math.floor(total / among.length);
  const extra = total - share * among.length;
  return among.map((p, i) => ({ id: p.id, delta: share + (i < extra ? 1 : 0) }));
}

/** Divide secondo i pesi; i centesimi che avanzano vanno uno a testa ai primi. */
function shareOut(total: number, weights: number[]): number[] {
  const all = sum(weights);
  const parts = weights.map((w) => Math.floor((total * w) / all));
  for (let left = total - sum(parts), i = 0; left > 0; left--, i++) parts[i % parts.length]++;
  return parts;
}

function settleUp(t: Table, o: Omit<Outcome, "round" | "counted">, finished = true) {
  for (const c of o.changes) t.players.find((p) => p.id === c.id)!.balance += c.delta;
  t.plate += o.plate;
  for (const p of t.players) p.fed = [];
  t.lastWin = { ...o, round: t.round, counted: finished ? 1 : 0 };
  if (finished) t.wins++;
}

const NEEDS: Partial<Record<Action["type"], Engine[]>> = {
  win: ["pot"], lose: ["pot"], stand: ["bank"], settle: ["bank"], answer: ["plate"],
  take: ["common"], give: ["common"], sweep: ["common"],
  feed: ["plate", "prizes", "bestia", "common"], prize: ["prizes"], bestia: ["bestia"], bet: ["pot", "bank", "plate", "race"], gate: ["race"], arrival: ["race"],
};

export function act(t: Table, me: Player, a: Action, now: number): void {
  const who = me.name;
  if ("hand" in a && a.hand !== t.hand) throw new RuleError("Il tavolo è appena cambiato: controlla e riprova.", "stale");
  const game = gameById(t.game);
  const engine = game.engine;
  /** Giochi in cui il risultato chiude tutte le puntate insieme. */
  const wholeHand = engine === "pot" || engine === "race";
  if (NEEDS[a.type] && !NEEDS[a.type]!.includes(engine)) throw new RuleError(`A ${game.name} non si può.`);

  switch (a.type) {
    case "bet": {
      const amount = checkAmount(a.amount);
      if (engine === "bank") {
        const dealer = active(t).find((p) => p.id === t.dealer);
        if (!dealer) throw new RuleError("Prima scegliete chi tiene il banco.");
        if (dealer === me) throw new RuleError("Tieni il banco: puntano gli altri.");
      }
      if (engine === "plate") {
        if (me.bets.length) throw new RuleError("Prima chiudi la carta che hai chiesto.");
        if (amount > t.plate - pot(t)) throw new RuleError("Nel piatto non c'è così tanto.");
      }
      if (engine === "race") {
        if (t.race.closed) throw new RuleError("Le puntate sono chiuse: la corsa è partita.");
        if (!Number.isInteger(a.horse) || a.horse! < 1 || a.horse! > t.race.horses) throw new RuleError("Scegli un cavallo.");
      }
      if (me.out) throw new RuleError(engine === "bank" ? "Hai detto “sto”." : "Sei fuori da questa mano.");
      if (amount > me.balance) throw new RuleError("Non hai abbastanza soldi nel portafogli.");
      if (me.bets.length >= MAX_BETS) throw new RuleError("Troppe puntate in questa mano.");
      me.balance -= amount;
      me.bets.push(amount);
      if (engine === "race") me.on.push(a.horse!);
      if (wholeHand) t.lastWin = null;
      return note(t, { ...(engine === "race" ? { label: `cavallo ${a.horse}` } : {}), t: now, type: game.bet === "Carta" ? "ask" : "bet", who, amount });
    }
    case "unbet": {
      if (engine === "race" && t.race.closed) throw new RuleError("Le puntate sono chiuse: la corsa è partita.");
      const fromPlate = me.bets.length === 0;
      const amount = fromPlate ? me.fed.at(-1) : me.bets.at(-1);
      if (amount === undefined) throw new RuleError("Non hai niente da riprendere.");
      if (fromPlate) {
        if (t.plate - pot(t) < amount) throw new RuleError("Qualcuno sta già giocando quei soldi.");
        me.fed.pop();
        t.plate -= amount;
      } else {
        me.bets.pop();
        me.on.pop();
        if (engine === "pot" ? pot(t) === 0 : me.bets.length === 0) {
          for (const p of engine === "pot" ? t.players : [me]) p.out = false;
        }
      }
      me.balance += amount;
      return note(t, { t: now, type: "unbet", who, amount });
    }
    case "lose": {
      if (pot(t) === 0) throw new RuleError("Non c'è ancora niente sul tavolo.");
      if (me.out) return;
      me.out = true;
      return note(t, { t: now, type: "lose", who });
    }
    case "stand": {
      if (!me.bets.length) throw new RuleError("Non hai ancora puntato.");
      if (me.out) return;
      me.out = true;
      return note(t, { t: now, type: "stand", who });
    }
    case "unlose": {
      if (!me.out) return;
      me.out = false;
      return note(t, { t: now, type: "unlose", who });
    }
    case "win": {
      const total = pot(t);
      if (total === 0) throw new RuleError("Non c'è ancora niente sul tavolo.");
      const winners = sharers(t, me, a.with);
      const seats = t.players.map((p) => ({ id: p.id, delta: 0, bets: p.bets, out: p.out }));
      for (const x of split(total, winners)) seats.find((s) => s.id === x.id)!.delta = x.delta;
      for (const p of t.players) {
        p.bets = [];
        p.out = false;
      }
      const names = winners.map((p) => p.name);
      settleUp(t, { kind: "win", names, amount: total, changes: seats, plate: 0 });
      t.hand++;
      return note(t, { t: now, type: "win", who, amount: total, ...(names.length > 1 ? { names } : {}) });
    }
    case "settle": {
      const dealer = t.players.find((p) => p.id === t.dealer);
      if (!dealer) throw new RuleError("Prima scegliete chi tiene il banco.");
      if (!Array.isArray(a.seats) || !a.seats.length || !["win", "lose", "push"].includes(a.result)) {
        throw new RuleError("Richiesta non valida.", "bad_request");
      }
      const pct = a.pct ?? 100;
      if (!game.payouts!.some((x) => x.pct === pct)) throw new RuleError("Richiesta non valida.", "bad_request");
      const rows = [...new Set(a.seats.map((s) => s?.id))].map((id) => {
        const p = t.players.find((x) => x.id === id);
        if (!p || p === dealer) throw new RuleError("Richiesta non valida.", "bad_request");
        if (p !== me && dealer !== me) throw new RuleError("Solo chi tiene il banco può farlo.");
        const bet = sum(p.bets);
        if (!bet || bet !== a.seats.find((s) => s.id === id)!.bet) throw new RuleError("La puntata è appena cambiata: controlla.");
        return { p, bet };
      });
      const changes: Outcome["changes"] = [];
      let dealerDelta = 0;
      let amount = 0;
      for (const { p, bet } of rows) {
        const prize = a.result === "win" ? Math.floor((bet * pct) / 100) : 0;
        changes.push({ id: p.id, delta: a.result === "lose" ? 0 : bet + prize, bets: p.bets, out: p.out });
        dealerDelta += a.result === "lose" ? bet : -prize;
        amount += a.result === "win" ? prize : bet;
      }
      if (dealer.balance + dealerDelta < 0) {
        throw new RuleError(`${dealer.name} non ha abbastanza soldi per pagare: deve aggiungerne al portafogli.`);
      }
      changes.push({ id: dealer.id, delta: dealerDelta });
      for (const { p } of rows) {
        p.bets = [];
        p.out = false;
      }
      const names = rows.map((x) => x.p.name);
      settleUp(t, { kind: a.result, names, amount, changes, plate: 0 }, pot(t) === 0);
      const type = a.result === "win" ? "wins" : a.result === "lose" ? "loses" : "push";
      return note(t, { t: now, type, who: names[0], amount, ...(names.length > 1 ? { names } : {}) });
    }
    case "feed": {
      const amount = checkAmount(a.amount);
      if (amount > me.balance) throw new RuleError("Non hai abbastanza soldi nel portafogli.");
      if (me.fed.length >= MAX_BETS) throw new RuleError("Troppe quote in questa mano.");
      me.balance -= amount;
      me.fed.push(amount);
      t.plate += amount;
      return note(t, { t: now, type: "feed", who, amount });
    }
    case "answer": {
      const bet = sum(me.bets);
      if (!bet) throw new RuleError("Non hai chiesto carta.");
      const won = a.won === true;
      const twice = a.double === true;
      // Vincendo doppio non si tocca quello che altri stanno già giocando.
      const free = t.plate - pot(t) + bet;
      const moved = !twice ? bet : won ? Math.min(bet * 2, free) : bet * 2;
      if (!won && moved - bet > me.balance) throw new RuleError("Non hai abbastanza soldi per pagare doppio: aggiungine al portafogli.");
      const bets = me.bets;
      me.bets = [];
      settleUp(t, {
        kind: won ? "win" : "lose", names: [who], amount: moved, plate: won ? -moved : moved,
        changes: [{ id: me.id, delta: won ? bet + moved : bet - moved, bets, out: false }],
      });
      return note(t, { t: now, type: won ? "wins" : "loses", who, amount: moved });
    }
    case "take": {
      const amount = checkAmount(a.amount);
      if (amount > t.plate) throw new RuleError("Nel piatto non c'è così tanto.");
      settleUp(t, { kind: "win", names: [who], amount, changes: [{ id: me.id, delta: amount }], plate: -amount }, amount === t.plate);
      return note(t, { t: now, type: "wins", who, amount });
    }
    case "give": {
      const amount = checkAmount(a.amount);
      const to = seated(t, a.to);
      if (to === me) throw new RuleError("Richiesta non valida.", "bad_request");
      if (amount > me.balance) throw new RuleError("Non hai abbastanza soldi nel portafogli.");
      const changes = [{ id: me.id, delta: -amount }, { id: to.id, delta: amount }];
      settleUp(t, { kind: "give", names: [who, to.name], amount, changes, plate: 0 }, false);
      return note(t, { t: now, type: "give", who, amount, names: [to.name] });
    }
    case "sweep": {
      const amount = t.plate;
      if (amount === 0) throw new RuleError("Il piatto è vuoto.");
      const winners = sharers(t, me, a.with);
      const names = winners.map((p) => p.name);
      settleUp(t, { kind: "win", names, amount, changes: split(amount, winners), plate: -amount });
      return note(t, { t: now, type: "win", who, amount, ...(names.length > 1 ? { names } : {}) });
    }
    case "prize": {
      const prize = game.prizes!.find((p) => p.key === a.key);
      if (!prize) throw new RuleError("Richiesta non valida.", "bad_request");
      if (t.plate === 0) throw new RuleError("Non c'è ancora niente nel piatto.");
      const claimed = t.round?.claimed ?? [];
      if (claimed.includes(prize.key)) throw new RuleError(`${prize.label}: già vinto.`);
      const base = t.round?.base ?? t.plate;
      const amount = prizeAmount(prize, t.plate, base, claimed.length === game.prizes!.length - 1);
      if (amount === 0) throw new RuleError("Nel piatto c'è troppo poco per questo premio.");
      const winners = sharers(t, me, a.with);
      const names = winners.map((p) => p.name);
      const empty = amount === t.plate;
      settleUp(t, { kind: "prize", label: prize.label, names, amount, changes: split(amount, winners), plate: -amount }, empty);
      t.round = empty ? null : { base, claimed: [...claimed, prize.key] };
      return note(t, { t: now, type: "prize", who, amount, label: prize.label, names });
    }
    case "bestia": {
      const total = t.plate;
      if (total === 0) throw new RuleError("Il piatto è vuoto.");
      const rows = Object.entries(a.tricks ?? {}).map(([id, n]) => ({ p: seated(t, id), n }));
      if (rows.some((r) => ![0, 1, 2, 3].includes(r.n)) || sum(rows.map((r) => r.n)) !== 3) {
        throw new RuleError("Le prese devono essere tre in tutto.");
      }
      const winners = rows.filter((r) => r.n > 0);
      const losers = rows.filter((r) => r.n === 0);
      const poor = losers.find((r) => r.p.balance < total);
      if (poor) throw new RuleError(`${poor.p.name} non ha abbastanza soldi per la bestia: deve aggiungerne al portafogli.`);
      const changes = winners.map((r) => ({ id: r.p.id, delta: Math.floor((total * r.n) / 3) }));
      changes[0].delta += total - sum(changes.map((c) => c.delta));
      changes.push(...losers.map((r) => ({ id: r.p.id, delta: -total })));
      const names = winners.map((r) => r.p.name);
      settleUp(t, { kind: "bestia", names, amount: total, changes, plate: losers.length * total - total });
      note(t, { t: now, type: "win", who: names[0], amount: total, ...(names.length > 1 ? { names } : {}) });
      if (losers.length) note(t, { t: now, type: "bestia", who, amount: total, names: losers.map((r) => r.p.name) });
      return;
    }
    case "share": {
      if (t.plate === 0) throw new RuleError("Il piatto è vuoto.");
      if (pot(t) > 0) throw new RuleError("Prima chiudete le carte chieste.");
      const amount = t.plate;
      const all = active(t);
      settleUp(t, { kind: "share", names: all.map((p) => p.name), amount, changes: split(amount, all), plate: -amount }, false);
      t.round = null;
      return note(t, { t: now, type: "share", who, amount });
    }
    case "undoWin": {
      const w = t.lastWin;
      const seat = (id: string) => t.players.find((p) => p.id === id)!;
      if (!w || (wholeHand && pot(t) > 0) || w.changes.some((c) => c.bets?.length && seat(c.id).bets.length)) {
        throw new RuleError("Non si può più annullare: il gioco è andato avanti.");
      }
      const reserved = engine === "plate" ? pot(t) + sum(w.changes.flatMap((c) => c.bets ?? [])) : 0;
      if (t.plate - w.plate < reserved) {
        throw new RuleError("Non si può più annullare: quei soldi sono già usciti dal piatto.");
      }
      const short = w.changes.find((c) => seat(c.id).balance < c.delta);
      if (short) throw new RuleError(`${seat(short.id).name} non ha più quei soldi nel portafogli.`);
      for (const c of w.changes) {
        const p = seat(c.id);
        p.balance -= c.delta;
        if (c.bets) Object.assign(p, { bets: c.bets, on: c.on ?? [], out: c.out ?? false });
      }
      t.plate -= w.plate;
      t.round = w.round;
      t.wins = Math.max(0, t.wins - w.counted);
      t.lastWin = null;
      if (wholeHand) t.hand++;
      if (engine === "race") t.race = { ...t.race, closed: true };
      return note(t, { t: now, type: "undoWin", who, amount: w.amount });
    }
    case "setup": {
      const next = GAMES.find((g) => g.id === a.game);
      if (!next || !Number.isSafeInteger(a.stake) || a.stake < 0 || a.stake > MAX_AMOUNT) {
        throw new RuleError("Richiesta non valida.", "bad_request");
      }
      const dealer = !next.dealer || a.dealer === null ? null : seated(t, a.dealer);
      if (next.engine === "bank" && !dealer) throw new RuleError("Scegliete chi tiene il banco.");
      if (next.engine === "race") {
        const { horses, places, split } = a.race ?? t.race;
        if (!dealer) throw new RuleError("Scegliete chi fa il giudice.");
        if (!Number.isInteger(horses) || horses < MIN_HORSES || horses > MAX_HORSES || !PLACES[places] || !["equal", "stake"].includes(split)) {
          throw new RuleError("Richiesta non valida.", "bad_request");
        }
        if (places >= horses) throw new RuleError("Devono pagare meno posti dei cavalli in gara.");
        const same = horses === t.race.horses && places === t.race.places && split === t.race.split;
        if (!same && pot(t) > 0) throw new RuleError("Ci sono puntate aperte: cambiate la corsa dopo l'arrivo.");
        if (!same) t.race = { horses, places, split, closed: false };
      }
      const changesGame = next.id !== t.game;
      const changesDealer = (dealer?.id ?? null) !== t.dealer;
      if ((changesGame || (changesDealer && engine === "bank")) && pot(t) > 0) {
        throw new RuleError("Prima chiudete le puntate aperte.");
      }
      if (changesGame && t.plate > 0) throw new RuleError("C'è ancora un piatto: vincetelo o dividetelo.");
      if (changesGame) {
        t.lastWin = null;
        t.round = null;
        t.hand++;
        note(t, { t: now, type: "game", who, label: next.name });
      }
      if (changesDealer && dealer) note(t, { t: now, type: "dealer", who: dealer.name, label: next.dealer });
      if (a.stake !== t.stake && a.stake) note(t, { t: now, type: "stake", who, amount: a.stake, label: next.stakeLabel });
      t.game = next.id;
      t.stake = a.stake;
      t.dealer = dealer?.id ?? null;
      return;
    }
    case "gate": {
      if (t.dealer !== me.id) throw new RuleError("Solo il giudice può farlo.");
      const closed = a.closed === true;
      if (closed && pot(t) === 0) throw new RuleError("Nessuno ha ancora puntato.");
      if (closed === t.race.closed) return;
      t.race = { ...t.race, closed };
      return note(t, { t: now, type: closed ? "gate" : "ungate", who });
    }
    case "arrival": {
      if (t.dealer !== me.id) throw new RuleError("Solo il giudice può segnare l'arrivo.");
      if (!t.race.closed) throw new RuleError("Prima chiudi le puntate.");
      const { horses, places, split: how } = t.race;
      const order: unknown = a.order;
      if (!Array.isArray(order) || order.length !== places || new Set(order).size !== places
        || order.some((h) => !Number.isInteger(h) || h < 1 || h > horses)) {
        throw new RuleError("Segna un cavallo diverso per ogni posto.", "bad_request");
      }
      const total = pot(t);
      if (total === 0) throw new RuleError("Nessuno ha puntato.");
      const betOn = (p: Player, h: number) => sum(p.bets.filter((_, i) => p.on[i] === h));
      // I posti su cui nessuno ha puntato lasciano la loro parte agli altri.
      const paid = order
        .map((h, i) => ({ pct: PLACES[places][i], backers: t.players.map((p) => ({ p, bet: betOn(p, h) })).filter((x) => x.bet > 0) }))
        .filter((x) => x.backers.length);
      const label = order.map((h, i) => `${i + 1}° cavallo ${h}`).join(", ");
      const back = new Map<Player, number>();
      const give = (p: Player, n: number) => back.set(p, (back.get(p) ?? 0) + n);
      if (!paid.length) for (const p of t.players) give(p, sum(p.bets));
      else {
        const lost = total - sum(paid.flatMap((x) => x.backers.map((b) => b.bet)));
        const parts = shareOut(lost, paid.map((x) => x.pct));
        paid.forEach((x, i) => {
          const wins = shareOut(parts[i], x.backers.map((b) => (how === "equal" ? 1 : b.bet)));
          x.backers.forEach((b, j) => give(b.p, b.bet + wins[j]));
        });
      }
      const changes = t.players.filter((p) => p.bets.length).map((p) => ({ id: p.id, delta: back.get(p) ?? 0, bets: p.bets, on: p.on, out: false }));
      const gains = t.players.filter((p) => p.bets.length).map((p) => ({ name: p.name, amount: (back.get(p) ?? 0) - sum(p.bets) }));
      for (const p of t.players) Object.assign(p, { bets: [], on: [] });
      settleUp(t, { kind: paid.length ? "race" : "push", names: gains.filter((g) => g.amount > 0).map((g) => g.name), amount: total, label, gains, changes, plate: 0 });
      t.race = { ...t.race, closed: false };
      t.hand++;
      note(t, { t: now, type: "arrival", who, label });
      for (const g of gains) if (g.amount > 0) note(t, { t: now, type: "wins", who: g.name, amount: g.amount });
      if (!paid.length) note(t, { t: now, type: "push", who, names: gains.map((g) => g.name), amount: total });
      return;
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
      if (t.dealer === me.id) {
        if (engine === "bank" && pot(t) > 0) throw new RuleError("Tieni il banco: prima chiudi le puntate aperte.");
        t.dealer = null;
      }
      if (engine === "plate" && me.bets.length) {
        t.plate += sum(me.bets); // la carta chiesta e non chiusa si considera persa
        me.bets = [];
      }
      me.left = true;
      return note(t, { t: now, type: "leave", who, amount: me.balance });
    }
    default:
      throw new RuleError("Richiesta non valida.", "bad_request");
  }
}

/** Quello che vedono tutti: mai i token. */
export function publicView(t: Table, online: Set<string>): PublicTable {
  return {
    code: t.code,
    v: t.v,
    hand: t.hand,
    players: t.players.map(({ id, name, balance, put, bets, on, fed, out, left }) => ({
      id, name, balance, put, bets, on, fed, out, left, online: online.has(id),
    })),
    game: t.game,
    stake: t.stake,
    dealer: t.dealer,
    plate: t.plate,
    race: t.race,
    round: t.round,
    lastWin: t.lastWin && { gains: t.lastWin.gains, kind: t.lastWin.kind, amount: t.lastWin.amount, names: t.lastWin.names, label: t.lastWin.label },
    log: t.log,
  };
}
