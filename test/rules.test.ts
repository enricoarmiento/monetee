import assert from "node:assert/strict";
import { test } from "node:test";
import { act, join, newTable, pot, publicView, RuleError, type Table } from "../src/server/rules.ts";
import { chipValues, euro, parseMoney, sum } from "../src/shared.ts";

const tok = (n: string) => n.padEnd(24, "x");
const seat = (t: Table, name: string, wallet = 2000, online = false, reclaim = false) =>
  join(t, { name, wallet, token: tok(name + t.players.length), reclaim }, "id" + t.players.length, () => online, 0);
const balanced = (t: Table) =>
  assert.equal(sum(t.players.map((p) => p.balance + sum(p.bets))), sum(t.players.map((p) => p.put)));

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
  assert.deepEqual(chipValues(2000), [20, 50, 100, 200]);
  assert.deepEqual(chipValues(100000), [1000, 2000, 5000, 10000]);
  assert.equal(chipValues(1e9).length, 4);
});
