// Un giro di ogni meccanica dallo schermo. Uso: BASE=... node test/games.cjs [cartella screenshot] [gioco...]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.env.BASE ?? "http://localhost:8787";
const [, , shots, ...only] = process.argv;

const btn = (p, name) => p.getByRole("button", { name, exact: true });
const wallet = (p, text) => p.locator(".wallet-amount", { hasText: new RegExp(`^${text}\\s€$`) }).waitFor();
const centre = (p, text) => p.locator(".pot-amount", { hasText: new RegExp(`^${text}\\s€$`) }).waitFor();
const closed = (p) => p.locator(".sheet").waitFor({ state: "detached" });
const amount = (p, v) => p.getByLabel("Quanto punti").fill(v);

const GAMES = {
  "Sette e mezzo": async ({ a, b, c, snap }) => {
    await btn(b, "Aggiungi 10 centesimi").click(); await btn(b, "Carta da 0,10").click(); await centre(a, "0,10");
    await amount(b, "0,20"); await snap(b, "carta"); await btn(b, "Carta da 0,20").click(); await centre(c, "0,30");
    await btn(b, "Sto").click(); await b.getByText(/Stai con 0,30/).waitFor(); await snap(b, "sto");
    await amount(c, "1"); await btn(c, "Carta da 1").click(); await centre(a, "1,30"); await snap(a, "banco");
    await btn(a, "Paga Bruno").click(); await snap(a, "paga"); await a.getByRole("button", { name: /reale/ }).click();
    await wallet(b, "20,60"); await wallet(a, "19,40");
    await btn(c, "Ho perso").click(); await wallet(c, "19"); await wallet(a, "20,40"); await snap(c, "perso");
    await btn(c, "Annulla").click(); await centre(a, "1"); await btn(a, "Incassa da Carlotta").click(); await wallet(a, "20,40");
    await btn(a, "Passa il banco").click(); await a.locator(".sheet").getByRole("button", { name: "Bruno", exact: true }).click(); await snap(a, "passa");
    await btn(a, "Salva").click(); await closed(a); await b.getByText("Tieni il banco").waitFor(); await btn(a, "Ho vinto").waitFor();
  },
  "Piattino": async ({ a, b, c, snap }) => {
    for (const p of [a, b, c]) { await btn(p, "Quota 1").click(); await btn(p, "Metti nel piatto").click(); await wallet(p, "19"); }
    await centre(a, "3"); await btn(a, "Aggiungi 10 centesimi").click(); await snap(a, "chiede"); await btn(a, "Carta da 0,10").click();
    await a.getByText("Hai chiesto carta da").waitFor(); await snap(a, "chiesta"); await b.getByText(/carta da 0,10/).first().waitFor(); await snap(b, "visto");
    await btn(a, "Ho vinto").click(); await wallet(a, "19,10"); await centre(b, "2,90");
    await amount(b, "0,50"); await btn(b, "Carta da 0,50").click(); await btn(b, "Asso: doppio").click(); await wallet(b, "18"); await centre(a, "3,90");
    await btn(c, "Piattino (tutto)").click(); await btn(c, "Carta da 3,90").click(); await btn(c, "Ho vinto").click(); await wallet(c, "22,90"); await centre(a, "0");
  },
  "Saltacavallo": async ({ a, b, c, snap }) => {
    for (const p of [a, b]) { await btn(p, "Perdo una vita (1)").click(); await wallet(p, "19"); }
    await btn(c, "Re: ne prendo una (1)").click(); await wallet(c, "21"); await centre(a, "1");
    await btn(a, "Do una vita a…").click(); await snap(a, "vita"); await a.locator(".sheet").getByRole("button", { name: "Bruno" }).click(); await wallet(b, "20"); await closed(a);
    await snap(a, "tavolo"); await btn(b, "Sono l'ultimo: prendo il piatto").click(); await b.getByRole("button", { name: /^Prendi/ }).click(); await wallet(b, "21");
  },
  "Stoppa": async ({ a, b, c, snap }) => {
    for (const p of [a, b, c]) { await btn(p, "Metti (1)").click(); await wallet(p, "19"); }
    await amount(a, "2"); await btn(a, "Metti (2)").click(); await centre(b, "5"); await snap(b, "tavolo");
    await amount(b, "1,50"); await btn(b, "Punto piccolo (1,50)").click(); await wallet(b, "20,50");
    await btn(c, "Punto grosso: prendo il piatto").click(); await c.getByRole("button", { name: /^Prendi/ }).click(); await wallet(c, "22,50");
  },
  "Tombola": async ({ a, b, c, snap }) => {
    await btn(a, "+1 cartella 1").click(); await btn(a, "+1 cartella 1").click(); await snap(a, "cartelle"); await btn(a, "Metti").click(); await wallet(a, "18");
    for (const p of [b, c]) { await btn(p, "+1 cartella 1").click(); await btn(p, "Metti").click(); await wallet(p, "19"); }
    await centre(b, "4"); await btn(b, "Ho vinto un premio").click(); await snap(b, "premi"); await b.getByRole("button", { name: /^Ambo/ }).click(); await wallet(b, "19,40"); await closed(b);
    await btn(c, "Ho vinto un premio").click(); assert.ok(await c.locator(".sheet").getByRole("button", { name: /^Ambo/ }).isDisabled());
    await c.locator(".sheet").getByRole("button", { name: /^Tombola/ }).click(); await wallet(c, "22,60"); await centre(a, "0");
  },
  "Bestia": async ({ a, b, c, snap }) => {
    for (const p of [a, b, c]) { await btn(p, "Quota 1").click(); await btn(p, "Metti").click(); await wallet(p, "19"); }
    await centre(a, "3"); await btn(a, "Fine mano: segna le prese").click();
    const row = (n) => a.getByRole("group", { name: n });
    await row("Anna").getByRole("button", { name: "2" }).click(); await row("Bruno").getByRole("button", { name: "1" }).click(); await row("Carlotta").getByRole("button", { name: "Bestia" }).click();
    await snap(a, "prese"); await a.getByRole("button", { name: /^Conferma/ }).click(); await wallet(a, "21"); await wallet(b, "20"); await wallet(c, "16"); await centre(b, "3");
    await btn(b, "Scegli un altro gioco").count(); await b.locator(".game-name").click(); await snap(b, "dividi"); await b.getByRole("button", { name: /^Smettiamo/ }).click(); await wallet(b, "21");
  },
  "Cavalli da Monticchio": async ({ a, b, c, snap }) => {
    const horse = (p, n) => btn(p, "Cavallo " + n);
    await a.locator(".horses button").nth(7).waitFor(); assert.equal(await b.locator(".horses button").count(), 8);
    await btn(b, "Punta").click(); await b.getByText("Prima scegli un cavallo").waitFor();
    for (const [p, h, v] of [[a, 3, "1"], [b, 3, "1"], [c, 5, "3"], [c, 7, "1"]]) { await horse(p, h).click(); await amount(p, v); if (v === "3") await snap(p, "punta"); await btn(p, "Punta sul " + h).click(); await p.waitForFunction(() => document.querySelector("#bet").value === ""); if (h === 5) await horse(p, 5).click(); }
    await centre(a, "6"); await snap(a, "giudice"); await btn(a, "Partiti! Chiudi le puntate").click();
    await b.getByText("corsa partita!").waitFor(); await snap(b, "aspetta");
    await horse(a, 3).click(); await horse(a, 1).click(); await horse(a, 8).click(); await snap(a, "arrivo");
    await btn(a, "Conferma l'arrivo").click(); await wallet(a, "22"); await wallet(b, "22"); await wallet(c, "16"); await b.waitForTimeout(400);
    assert.ok(await b.evaluate(() => document.querySelector(".pot .link").getBoundingClientRect().bottom <= document.querySelector(".players").getBoundingClientRect().top + 1), "risultato sovrapposto");
    await b.waitForTimeout(4000); await snap(b, "fine"); await snap(c, "fine2");
    await btn(b, "Annulla").click(); await wallet(c, "16"); await wallet(b, "19"); await a.getByText("Quando arrivano").waitFor();
  },
  "Poker": async ({ a, b, c, snap }) => {
    for (const p of [a, b]) { await p.getByRole("button", { name: /^(Invito|Vedo) 1$/ }).click(); await btn(p, "Punta").click(); await wallet(p, "19"); }
    await btn(c, "Passo").click(); await a.getByText("ha passato").waitFor(); await snap(a, "tavolo");
    await btn(b, "Ho vinto").click(); await b.getByRole("button", { name: /^Prendi/ }).click(); await wallet(b, "21");
  },
};

(async () => {
  const browser = await chromium.launch();
  const errors = [], codes = [];
  const play = async (name) => {
    const phones = [];
    const sizes = [[390, 844], [360, 640], [390, 844]];
    for (const [width, height] of sizes) {
      const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
      p.setDefaultTimeout(9000);
      p.on("pageerror", (e) => errors.push(name + ": " + e.message));
      phones.push(p);
    }
    const [a, b, c] = phones;
    const snap = async (p, n) => { if (shots && shots !== "-") { await p.waitForTimeout(250); await p.screenshot({ path: `${shots}/${name.replace(/ /g, "-")}-${n}.png` }); } };
    try {
      await a.goto(BASE, { waitUntil: "networkidle" }); await btn(a, "Crea un tavolo").click(); await a.waitForURL(/\/t\/\w{5}$/);
      const url = a.url(); codes.push(url.slice(-5));
      for (const [p, who] of [[a, "Anna"], [b, "Bruno"], [c, "Carlotta"]]) {
        if (p !== a) await p.goto(url);
        await p.getByLabel("Come ti chiami?").fill(who); await p.getByLabel("Quanto metti nel portafogli?").fill("20");
        await btn(p, "Siediti al tavolo").click(); await p.locator(".wallet-amount").waitFor();
        if (p === a) {
          await snap(a, "giochi"); await a.getByRole("button", { name: new RegExp("^" + name) }).click();
          await a.locator("#stake").fill("1");
          if (name.startsWith("Cavalli")) for (let i = 0; i < 2; i++) await btn(a, "Un cavallo in più").click();
          await snap(a, "scelta"); await btn(a, "Giochiamo a " + name).click(); await closed(a);
        }
      }
      await GAMES[name]({ a, b, c, snap });
      const all = (await a.locator(".who small").allInnerTexts()).reduce((x, t) => x + parseFloat(t.replace(",", ".")), 0);
      assert.ok(all <= 60.001, String(all));
      for (const p of phones) assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      console.log("OK", name);
    } catch (e) {
      errors.push(`${name}: ${e.stack.split("\n").slice(0, 9).join("\n")}`);
      if (shots && shots !== "-") for (const [i, p] of phones.entries()) await p.screenshot({ path: `${shots}/ERR-${name.replace(/ /g, "-")}-${i}.png` });
    }
    for (const p of phones) await p.context().close();
  };
  const names = Object.keys(GAMES).filter((n) => !only.length || only.includes(n));
  for (let i = 0; i < names.length; i += 4) await Promise.all(names.slice(i, i + 4).map(play));
  await browser.close();
  console.log("TAVOLI", codes.join(","));
  if (errors.length) { console.error(errors.join("\n\n")); process.exit(1); }
  console.log("GIOCHI OK");
})();
