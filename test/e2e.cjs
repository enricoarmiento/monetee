// Partita completa con tre telefoni. Uso: BASE=http://localhost:8787 node test/e2e.cjs [cartella screenshot]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.env.BASE ?? "http://localhost:8787";
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const phone = async (w = 390, h = 844) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && !/Failed to load|WebSocket|ERR_/.test(m.text()) && errors.push(m.text()));
    return p;
  };
  const snap = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
  const btn = (p, name) => p.getByRole("button", { name, exact: true });
  const pot = (p, text) => p.locator(".pot-amount", { hasText: text }).waitFor();
  const wallet = async (p, text) => p.locator(".wallet-amount", { hasText: new RegExp(`^${text}\\s€$`) }).waitFor();
  const sit = async (p, name, money) => {
    await p.getByLabel("Come ti chiami?").fill(name);
    await p.getByLabel("Quanto metti nel portafogli?").fill(money);
    await btn(p, "Siediti al tavolo").click();
    await p.locator(".wallet-amount").waitFor();
  };
  const bet = async (p, amount) => {
    await p.getByLabel("Quanto punti").fill(amount);
    await btn(p, "Punta").click();
    await p.waitForFunction(() => document.querySelector("#bet").value === "");
  };

  const [a, b, c] = [await phone(), await phone(), await phone(375, 667)];
  await a.goto(BASE); await a.waitForLoadState("networkidle"); await snap(a, "1-home");
  await btn(a, "Crea un tavolo").click();
  await a.waitForURL(/\/t\/\w{5}$/);
  const url = a.url(), code = url.slice(-5);
  await a.getByLabel("Come ti chiami?").waitFor(); await snap(a, "2-siediti");
  await btn(a, "Aggiungi 50 euro").click(); await btn(a, "Aggiungi 2 centesimi").click();
  assert.equal(await a.getByLabel("Quanto metti nel portafogli?").inputValue(), "50,02");
  await sit(a, "Anna", "20");
  await a.getByRole("button", { name: /^Gioco libero/ }).click(); await btn(a, "Giochiamo a Gioco libero").click();
  await a.locator(".sheet").waitFor({ state: "detached" }); await snap(a, "3-sola");
  await btn(a, "Invita").click(); await snap(a, "4-invito"); await btn(a, "Chiudi").click();

  await b.goto(BASE); await b.waitForLoadState("networkidle");
  await b.getByLabel("Hai un codice?").fill(code.toLowerCase());
  await btn(b, "Entra").click();
  await sit(b, "Bruno", "50,50");
  await c.goto(url);
  await c.getByLabel("Come ti chiami?").fill("anna");
  await c.getByLabel("Quanto metti nel portafogli?").fill("5");
  await btn(c, "Siediti al tavolo").click();
  await c.getByText("C'è già Anna al tavolo").waitFor();
  await sit(c, "Carlotta", "10");
  await a.getByText("Carlotta", { exact: true }).waitFor();

  await bet(a, "1"); await pot(b, "1");
  await btn(b, "Pareggia 1").click(); await btn(b, "Aggiungi 50 centesimi").click();
  await btn(b, "Aggiungi 20 centesimi").click(); await btn(b, "Aggiungi 5 euro").click();
  assert.equal(await b.getByLabel("Quanto punti").inputValue(), "6,70"); await snap(b, "5-punta");
  await btn(b, "Azzera importo").click(); await btn(b, "Aggiungi 2 euro").click(); await btn(b, "Aggiungi 1 centesimo").click();
  await b.getByLabel("Quanto punti").fill("2"); await btn(b, "Punta").click();
  await pot(c, "3"); await bet(c, "2"); await bet(a, "1,50"); await pot(c, "6,50");
  await a.getByRole("button", { name: /^Riprendi/ }).click(); await pot(b, "5");
  await bet(a, "1"); await pot(c, "6");
  await snap(c, "12-piccolo"); await btn(c, "Ho perso").click(); await a.getByText("ha perso la mano").first().waitFor();
  await a.waitForTimeout(300); await snap(a, "6-mano"); await snap(c, "7-perso");
  await btn(a, "Ho vinto").click(); await snap(a, "8-vinto"); await a.getByRole("button", { name: /^Prendi/ }).click();
  await wallet(a, "24"); await b.getByText("Anna vince", { exact: true }).waitFor(); await b.waitForTimeout(400); await snap(b, "9-fine");
  await b.getByRole("button", { name: /Annulla/ }).click(); await pot(a, "6"); await wallet(a, "18");
  await btn(a, "Ho vinto").click(); await btn(a, "Bruno").click(); await a.getByRole("button", { name: /^Dividi/ }).click();
  await wallet(a, "21"); await wallet(b, "51,50");

  // ricarica della pagina: stesso posto
  await a.reload(); await wallet(a, "21");

  // due "ho vinto" nello stesso istante: uno solo prende il piatto
  await bet(a, "1"); await bet(b, "1"); await pot(c, "2"); await pot(a, "2"); await pot(b, "2");
  await btn(a, "Ho vinto").click(); await btn(b, "Ho vinto").click();
  await Promise.all([a, b].map((p) => p.getByRole("button", { name: /^Prendi/ }).click()));
  await a.waitForTimeout(800);
  const total = async (p) => (await p.locator(".who small").allInnerTexts()).map((t) => parseFloat(t.replace(",", "."))).reduce((x, y) => x + y, 0);
  assert.equal(await total(c), 80.5);

  // rete assente, poi torna: la puntata arriva una volta sola
  await b.context().setOffline(true);
  await b.getByLabel("Quanto punti").fill("3"); await btn(b, "Punta").click();
  await b.waitForTimeout(600); await b.context().setOffline(false);
  await pot(a, "3"); await b.waitForTimeout(1500); await pot(b, "3");
  assert.equal(await a.locator(".pot-amount").innerText(), "3\u00a0€");

  // raffica in parallelo da tutti
  const fire = (p, code, n) => p.evaluate(async ([code, n]) => {
    const s = JSON.parse(localStorage.getItem("monetee:seat:" + code));
    const { state } = await (await fetch("/api/tables/" + code)).json();
    const r = await Promise.all(Array.from({ length: n }, () => fetch(`/api/tables/${code}/act`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: s.id, token: s.token, op: crypto.randomUUID(), action: { type: "bet", hand: state.hand, amount: 10 } }) }).then((x) => x.json())));
    return r.filter((x) => x.ok).length;
  }, [code, n]);
  assert.deepEqual(await Promise.all([fire(a, code, 20), fire(b, code, 20), fire(c, code, 20)]), [20, 20, 20]);
  await pot(a, "9");

  // telefono scarico: Bruno rientra da un altro con lo stesso nome
  await b.context().close(); await a.getByText("non collegato").waitFor();
  const b2 = await phone(1200, 800); await b2.goto(url);
  await b2.getByLabel("Come ti chiami?").fill("bruno"); await b2.getByLabel("Quanto metti nel portafogli?").fill("1");
  await btn(b2, "Siediti al tavolo").click(); await btn(b2, "Sono io, rientro").click();
  await b2.locator(".wallet-amount").waitFor(); await b2.waitForTimeout(400); await snap(b2, "10-desktop");
  await btn(b2, "Modifica").click(); await b2.getByLabel("Importo da aggiungere o togliere").fill("10");
  await btn(b2, "Aggiungi").click(); await b2.locator(".sheet").waitFor({ state: "detached" });
  assert.equal(await total(a), 90.5 - 9);
  await btn(c, "Modifica").click(); await snap(c, "11-portafogli"); await btn(c, "Lascia il tavolo").click(); await btn(c, "Lascia il tavolo").click();
  await c.waitForURL(BASE + "/"); await a.getByText("ha lasciato il tavolo").waitFor();
  await c.goto(BASE + "/t/ZZZZZ"); await c.getByText("Tavolo non trovato").waitFor();
  const overflow = await a.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.equal(overflow, 0);
  assert.deepEqual(errors, []);
  console.log("TUTTO OK, tavolo", code);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
