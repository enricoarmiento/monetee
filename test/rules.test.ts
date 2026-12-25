import assert from "node:assert/strict";
import { test } from "node:test";
import { act, join, newTable, pot, publicView, RuleError, upgrade, type Table } from "../src/server/rules.ts";
import { euro, parseMoney, sum } from "../src/shared.ts";

const tok = (n: string) => n.padEnd(24, "x");
const seat = (t: Table, name: string, wallet = 2000, online = false, reclaim = false) =>
  join(t, { name, wallet, token: tok(name + t.players.length), reclaim }, "id" + t.players.length, () => online, 0);
const balanced = (t: Table) =>
  assert.equal(sum(t.players.map((p) => p.balance + sum(p.bets))) + t.plate, sum(t.players.map((p) => p.put)));

test("più giri di puntate, poi chi vince prende tutto", () => {
  const t = newTable("ABCDE");
  const [a, b, c] = ["Anna", "Bea", "Carlo"].map((n) => seat(t, n));
  act(t, a, { type: "bet", hand: 1, amount: 100 }, 0);
  act(t, b, { type: "bet", hand: 1, amount: 300 }, 0);
  act(t, a, { type: "bet", hand: 1, amount: 200 }, 0);
  act(t, c, { type: "lose", hand: 1 }, 0);
  assert.equal(pot(t), 600);
  act(t, a, { type: "win", hand: 1, with: [] }, 0);
  assert.deepEqual([a.balance, b.balance, c.balance, pot(t), t.hand], [2300, 1700, 2000, 0, 2]);
  assert.equal(c.out, false);
  assert.throws(() => act(t, b, { type: "win", hand: 1, with: [] }, 0), RuleError);
  balanced(t);
});

test("annullare una vincita ripristina tutto", () => {
  const t = newTable("ABCDE");
  const [a, b] = ["Anna", "Bea"].map((n) => seat(t, n));
  act(t, a, { type: "bet", hand: 1, amount: 100 }, 0);
  act(t, b, { type: "bet", hand: 1, amount: 150 }, 0);
  act(t, b, { type: "lose", hand: 1 }, 0);
  act(t, a, { type: "win", hand: 1, with: [] }, 0);
  act(t, b, { type: "undoWin", hand: 2 }, 0);
  assert.deepEqual([a.balance, b.balance, pot(t), b.out], [1900, 1850, 250, true]);
  assert.equal(t.wins, 0);
  balanced(t);
  act(t, a, { type: "win", hand: 3, with: [] }, 0);
  act(t, b, { type: "bet", hand: 4, amount: 1 }, 0);
  assert.throws(() => act(t, b, { type: "undoWin", hand: 4 }, 0), RuleError);
});

test("piatto diviso: nessun centesimo si perde", () => {
  const t = newTable("ABCDE");
  const [a, b, c] = ["Anna", "Bea", "Carlo"].map((n) => seat(t, n));
  act(t, a, { type: "bet", hand: 1, amount: 100 }, 0);
  act(t, a, { type: "win", hand: 1, with: [b.id, c.id, b.id] }, 0);
  assert.deepEqual([a.balance, b.balance, c.balance], [1934, 2033, 2033]);
  balanced(t);
});

test("importi impossibili rifiutati", () => {
  const t = newTable("ABCDE");
  const a = seat(t, "Anna");
  for (const amount of [0, -5, 1.5, NaN, 2001, "3" as any, null as any]) {
    assert.throws(() => act(t, a, { type: "bet", hand: 1, amount }, 0), RuleError);
  }
  assert.throws(() => act(t, a, { type: "wallet", delta: -2001 }, 0), RuleError);
  assert.throws(() => act(t, a, { type: "win", hand: 1, with: [] }, 0), RuleError);
  assert.equal(a.balance, 2000);
});

test("nomi unici, posto recuperabile solo se scollegato", () => {
  const t = newTable("ABCDE");
  const a = seat(t, "Anna", 700);
  assert.throws(() => seat(t, " anna ", 1, true, true), { code: "name_taken" });
  assert.throws(() => seat(t, "anna", 1), { code: "reclaim" });
  assert.equal(seat(t, "anna", 1, false, true), a);
  assert.equal(a.balance, 700);
  assert.ok(!JSON.stringify(publicView(t, new Set())).includes(a.token));
});

test("uscire e portafogli mantengono il bilancio", () => {
  const t = newTable("ABCDE");
  const [a, b] = ["Anna", "Bea"].map((n) => seat(t, n));
  act(t, a, { type: "bet", hand: 1, amount: 500 }, 0);
  act(t, a, { type: "leave" }, 0);
  act(t, b, { type: "wallet", delta: 1000 }, 0);
  act(t, b, { type: "win", hand: 1, with: [] }, 0);
  assert.deepEqual([b.balance, b.put], [3500, 3000]);
  balanced(t);
});

test("lettura e scrittura degli importi", () => {
  const cases: [string, number | null][] = [
    ["12,50", 1250], ["12.5", 1250], ["1.000", 100000], ["1.000,20", 100020], ["0,2", 20], [",5", 50],
    ["5 €", 500], ["", null], ["abc", null], ["-3", null], ["1,234", null], ["99999999999", null],
  ];
  for (const [raw, cents] of cases) assert.equal(parseMoney(raw), cents, raw);
  assert.equal(euro(123456789), "1.234.567,89\u00a0€");
  assert.equal(euro(-50), "−0,50\u00a0€");
});

const table = (game: string, names: string[], stake = 100, dealer = 0) => {
  const t = newTable("ABCDE");
  const ps = names.map((n) => seat(t, n));
  act(t, ps[0], { type: "setup", hand: 1, game, stake, dealer: ps[dealer].id }, 0);
  return { t, ps };
};

test("sette e mezzo: il mazziere incassa e paga", () => {
  const { t, ps: [m, a, b, c] } = table("sette-e-mezzo", ["Mara", "Anna", "Bea", "Ciro"]);
  const h = t.hand;
  assert.throws(() => act(t, m, { type: "bet", hand: h, amount: 10 }, 0), RuleError);
  act(t, a, { type: "bet", hand: h, amount: 10 }, 0);
  act(t, a, { type: "bet", hand: h, amount: 20 }, 0);
  act(t, a, { type: "stand", hand: h }, 0);
  assert.throws(() => act(t, a, { type: "bet", hand: h, amount: 10 }, 0), RuleError);
  act(t, b, { type: "bet", hand: h, amount: 50 }, 0);
  act(t, c, { type: "bet", hand: h, amount: 40 }, 0);
  assert.throws(() => act(t, a, { type: "settle", hand: h, seats: [{ id: b.id, bet: 50 }], result: "lose" }, 0), RuleError);
  assert.throws(() => act(t, m, { type: "settle", hand: h, seats: [{ id: b.id, bet: 49 }], result: "lose" }, 0), RuleError);
  assert.throws(() => act(t, m, { type: "leave" }, 0), RuleError);
  act(t, a, { type: "settle", hand: h, seats: [{ id: a.id, bet: 30 }], result: "win", pct: 200 }, 0);
  assert.deepEqual([a.balance, m.balance, a.out], [2060, 1940, false]);
  act(t, c, { type: "bet", hand: h, amount: 5 }, 0); // gli altri continuano, si può ancora annullare
  act(t, b, { type: "undoWin", hand: h }, 0);
  assert.deepEqual([a.balance, sum(a.bets), a.out, m.balance], [1970, 30, true, 2000]);
  act(t, m, { type: "settle", hand: h, seats: [{ id: a.id, bet: 30 }, { id: b.id, bet: 50 }], result: "lose" }, 0);
  assert.equal(m.balance, 2080);
  assert.equal(t.wins, 0);
  act(t, c, { type: "settle", hand: h, seats: [{ id: c.id, bet: 45 }], result: "push" }, 0);
  assert.deepEqual([c.balance, t.wins, pot(t)], [2000, 1, 0]);
  act(t, a, { type: "wallet", delta: 100000 }, 0);
  act(t, a, { type: "bet", hand: h, amount: 5000 }, 0);
  assert.throws(() => act(t, a, { type: "settle", hand: h, seats: [{ id: a.id, bet: 5000 }], result: "win" }, 0), /non ha abbastanza/);
  balanced(t);
});

test("piatto: carta da 10 centesimi", () => {
  const { t, ps: [a, b] } = table("piattino", ["Anna", "Bea"]);
  const h = t.hand;
  assert.throws(() => act(t, a, { type: "bet", hand: h, amount: 10 }, 0), RuleError);
  act(t, a, { type: "feed", hand: h, amount: 100 }, 0);
  act(t, b, { type: "feed", hand: h, amount: 100 }, 0);
  act(t, b, { type: "unbet", hand: h }, 0);
  act(t, b, { type: "feed", hand: h, amount: 100 }, 0);
  act(t, a, { type: "bet", hand: h, amount: 10 }, 0);
  assert.throws(() => act(t, b, { type: "bet", hand: h, amount: 191 }, 0), RuleError);
  act(t, a, { type: "answer", hand: h, won: true }, 0);
  assert.deepEqual([a.balance, t.plate], [1910, 190]);
  act(t, b, { type: "bet", hand: h, amount: 190 }, 0);
  act(t, b, { type: "answer", hand: h, won: false }, 0);
  assert.deepEqual([b.balance, t.plate], [1710, 380]);
  act(t, a, { type: "undoWin", hand: h }, 0);
  assert.deepEqual([b.balance, sum(b.bets), t.plate], [1710, 190, 190]);
  act(t, b, { type: "answer", hand: h, won: true }, 0);
  assert.deepEqual([b.balance, t.plate], [2090, 0]);
  balanced(t);
});

test("tombola: premi in percentuale, la tombola prende il resto", () => {
  const { t, ps: [a, b] } = table("tombola", ["Anna", "Bea"]);
  const h = t.hand;
  act(t, a, { type: "feed", hand: h, amount: 555 }, 0);
  act(t, b, { type: "feed", hand: h, amount: 450 }, 0);
  act(t, a, { type: "prize", hand: h, key: "ambo", with: [] }, 0);
  assert.equal(t.plate, 905);
  assert.throws(() => act(t, b, { type: "prize", hand: h, key: "ambo", with: [] }, 0), RuleError);
  act(t, b, { type: "prize", hand: h, key: "terno", with: [a.id] }, 0);
  assert.equal(t.plate, 755);
  assert.throws(() => act(t, a, { type: "setup", hand: h, game: "poker", stake: 0, dealer: null }, 0), RuleError);
  act(t, b, { type: "prize", hand: h, key: "tombola", with: [] }, 0);
  assert.deepEqual([t.plate, t.round, t.wins], [0, null, 1]);
  act(t, a, { type: "undoWin", hand: h }, 0);
  assert.deepEqual([t.plate, t.round!.claimed, t.wins], [755, ["ambo", "terno"], 0]);
  act(t, a, { type: "share", hand: h }, 0);
  assert.equal(t.plate, 0);
  balanced(t);
});

test("bestia: prese da un terzo, chi resta a secco rimette il piatto", () => {
  const { t, ps: [a, b, c, d] } = table("bestia", ["Anna", "Bea", "Ciro", "Dino"]);
  const h = t.hand;
  for (const p of [a, b, c, d]) act(t, p, { type: "feed", hand: h, amount: 25 }, 0);
  assert.throws(() => act(t, a, { type: "bestia", hand: h, tricks: { [a.id]: 2 } }, 0), RuleError);
  act(t, a, { type: "bestia", hand: h, tricks: { [a.id]: 2, [b.id]: 1, [c.id]: 0 } }, 0);
  assert.deepEqual([a.balance, b.balance, c.balance, d.balance, t.plate], [2042, 2008, 1875, 1975, 100]);
  act(t, d, { type: "undoWin", hand: h }, 0);
  assert.deepEqual([a.balance, c.balance, t.plate], [1975, 1975, 100]);
  balanced(t);
});

test("i tavoli salvati prima dei modelli continuano a funzionare", () => {
  const old: any = newTable("ABCDE");
  const a = seat(old, "Anna");
  act(old, a, { type: "bet", hand: 1, amount: 100 }, 0);
  for (const k of ["wins", "game", "stake", "dealer", "plate", "round"]) delete old[k];
  delete old.players[0].fed;
  old.lastWin = { amount: 5, payouts: [], seats: [] };
  const t = upgrade(old);
  act(t, t.players[0], { type: "win", hand: 1, with: [] }, 0);
  assert.deepEqual([t.players[0].balance, t.wins], [2000, 1]);
});

test("mosse a caso in ogni gioco: i conti tornano sempre", () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const { t, ps } = table("libero", ["Anna", "Bea", "Ciro", "Dino"]);
  const games = ["sette-e-mezzo", "piattino", "stoppa", "cavalli", "poker", "bestia", "tombola", "mercante", "blackjack", "libero"];
  let done = 0;
  for (let i = 0; i < 40000; i++) {
    const me = ps[rnd(4)], other = ps[rnd(4)], hand = t.hand, amount = 1 + rnd(300);
    const bet = sum(other.bets);
    const actions: any[] = [
      { type: "bet", amount }, { type: "bet", amount }, { type: "unbet" }, { type: "lose" }, { type: "unlose" }, { type: "stand" },
      { type: "win", with: [other.id] }, { type: "undoWin" }, { type: "feed", amount }, { type: "answer", won: rnd(2) === 0, double: rnd(2) === 0 },
      { type: "take", amount }, { type: "give", amount, to: other.id }, { type: "sweep", with: [other.id] },
      { type: "bet", amount, horse: 1 + rnd(6) }, { type: "gate", closed: rnd(4) > 0 }, { type: "arrival", order: [1 + rnd(2), 3 + rnd(2), 5 + rnd(2)] },
      { type: "settle", seats: [{ id: other.id, bet }], result: ["win", "lose", "push"][rnd(3)], pct: [100, 150, 200][rnd(3)] },
      { type: "prize", key: ["ambo", "terno", "tombola", "primo", "terzo"][rnd(5)], with: [other.id] },
      { type: "bestia", tricks: { [ps[0].id]: rnd(4), [ps[1].id]: rnd(4), [ps[2].id]: 0 } },
      { type: "share" }, { type: "setup", game: games[rnd(10)], stake: 10, dealer: other.id }, { type: "wallet", delta: rnd(400) - 150 },
    ];
    const draft = structuredClone(t);
    try {
      act(draft, draft.players.find((p) => p.id === me.id)!, { ...actions[rnd(actions.length)], hand }, 0);
    } catch (e) {
      assert.ok(e instanceof RuleError, String(e));
      continue;
    }
    done++;
    Object.assign(t, draft);
    ps.splice(0, 4, ...t.players);
    balanced(t);
    assert.ok(t.plate >= 0 && t.wins >= 0 && t.players.every((p) => p.balance >= 0 && p.bets.every((b) => b > 0)));
    assert.ok(t.game !== "cavalli" || t.players.every((p) => p.on.length === p.bets.length));
    if (t.game === "piattino") assert.ok(t.plate >= pot(t));
  }
  assert.ok(done > 5000, String(done));
});

test("piattino: asso paga doppio, re vince doppio", () => {
  const { t, ps: [a, b] } = table("piattino", ["Anna", "Bea"]);
  const h = t.hand;
  for (const p of [a, b]) act(t, p, { type: "feed", hand: h, amount: 100 }, 0);
  act(t, a, { type: "bet", hand: h, amount: 10 }, 0);
  act(t, a, { type: "answer", hand: h, won: false, double: true }, 0);
  assert.deepEqual([a.balance, t.plate], [1880, 220]);
  act(t, b, { type: "bet", hand: h, amount: 50 }, 0);
  act(t, b, { type: "answer", hand: h, won: true, double: true }, 0);
  assert.deepEqual([b.balance, t.plate], [2000, 120]);
  act(t, b, { type: "bet", hand: h, amount: 120 }, 0); // "piattino" col re: non più di quello che c'è
  act(t, b, { type: "answer", hand: h, won: true, double: true }, 0);
  assert.deepEqual([b.balance, t.plate], [2120, 0]);
  balanced(t);
});

test("saltacavallo e stoppa: metti, prendi, dai, piatto a uno solo", () => {
  const { t, ps: [a, b, c] } = table("saltacavallo", ["Anna", "Bea", "Ciro"], 50);
  const h = t.hand;
  for (const p of [a, b, c]) act(t, p, { type: "feed", hand: h, amount: 50 }, 0);
  act(t, a, { type: "take", hand: h, amount: 50 }, 0);
  act(t, b, { type: "give", hand: h, amount: 50, to: c.id }, 0);
  assert.deepEqual([a.balance, b.balance, c.balance, t.plate], [2000, 1900, 2000, 100]);
  assert.throws(() => act(t, a, { type: "take", hand: h, amount: 101 }, 0), RuleError);
  act(t, c, { type: "sweep", hand: h, with: [] }, 0);
  assert.deepEqual([c.balance, t.plate, t.wins], [2100, 0, 1]);
  act(t, c, { type: "undoWin", hand: h }, 0);
  assert.deepEqual([c.balance, t.plate, t.wins], [2000, 100, 0]);
  balanced(t);
});

test("cavalli: stesso cavallo in più persone, cavalli senza puntate, arrivo deciso dal giudice", () => {
  const { t, ps: [g, a, b, c] } = table("cavalli", ["Gino", "Anna", "Bea", "Ciro"]);
  const setup = (places: number, split: "equal" | "stake") =>
    act(t, g, { type: "setup", hand: t.hand, game: "cavalli", stake: 0, dealer: g.id, race: { horses: 8, places, split } }, 0);
  const bet = (p: typeof a, horse: number, amount: number) => act(t, p, { type: "bet", hand: t.hand, amount, horse }, 0);
  const run = (order: number[]) => { act(t, g, { type: "gate", hand: t.hand, closed: true }, 0); act(t, g, { type: "arrival", hand: t.hand, order }, 0); };
  const now = () => [g, a, b, c].map((p) => p.balance);

  assert.throws(() => setup(8, "equal"), RuleError);
  setup(1, "equal");
  assert.throws(() => bet(a, 9, 10), RuleError);
  bet(a, 3, 100); bet(b, 3, 300); bet(c, 5, 200); bet(c, 7, 100);
  assert.throws(() => act(t, a, { type: "gate", hand: t.hand, closed: true }, 0), RuleError);
  assert.throws(() => act(t, g, { type: "arrival", hand: t.hand, order: [3] }, 0), RuleError);
  assert.throws(() => setup(2, "equal"), RuleError);
  act(t, g, { type: "gate", hand: t.hand, closed: true }, 0);
  assert.throws(() => bet(a, 3, 10), RuleError);
  assert.throws(() => act(t, a, { type: "unbet", hand: t.hand }, 0), RuleError);
  act(t, g, { type: "arrival", hand: t.hand, order: [3] }, 0);
  assert.deepEqual(now(), [2000, 2150, 2150, 1700]); // 3 € persi, metà a testa
  act(t, b, { type: "undoWin", hand: t.hand }, 0);
  assert.deepEqual([c.bets, c.on, t.race.closed], [[200, 100], [5, 7], true]);
  act(t, g, { type: "arrival", hand: t.hand, order: [8] }, 0); // nessuno sul vincente: tutto restituito
  assert.deepEqual(now(), [2000, 2000, 2000, 2000]);

  setup(1, "stake");
  bet(a, 3, 100); bet(b, 3, 300); bet(c, 5, 300); run([3]);
  assert.deepEqual(now(), [2000, 2075, 2225, 1700]);

  setup(3, "equal");
  bet(a, 1, 100); bet(b, 2, 100); bet(g, 3, 100); bet(c, 4, 200); run([1, 2, 3]); // 60/30/10 dei 2 € persi
  assert.deepEqual(now(), [2020, 2195, 2285, 1500]);
  bet(a, 1, 100); bet(b, 4, 100); run([1, 2, 3]); // secondo e terzo senza puntate: tutto al primo
  assert.deepEqual(now(), [2020, 2295, 2185, 1500]);
  balanced(t);
});
