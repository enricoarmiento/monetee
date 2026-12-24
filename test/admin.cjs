// Uso: BASE=... ADMIN_PASSWORD=... node test/admin.cjs [screenshot.png]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { BASE, ADMIN_PASSWORD } = process.env;
(async () => {
  assert.equal((await fetch(BASE + "/api/admin/stats")).status, 401);
  assert.equal((await fetch(BASE + "/api/admin/stats", { headers: { cookie: "spiccy_admin=x" } })).status, 401);
  assert.equal((await fetch(BASE + "/api/admin/login", { method: "POST", body: "null" })).status, 401);
  assert.equal((await fetch(BASE + "/api/admin/delete", { method: "POST", body: '{"code":"ABCDE"}' })).status, 401);
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(8000);
  await p.goto(BASE + "/admin");
  await p.getByLabel("Nome utente").fill("admin");
  await p.getByLabel("Password").fill("sbagliata");
  await p.getByRole("button", { name: "Entra" }).click();
  await p.getByText("password sbagliati").waitFor();
  await p.getByLabel("Password").fill(ADMIN_PASSWORD);
  await p.getByRole("button", { name: "Entra" }).click();
  await p.getByText("Collegati ora").waitFor();
  await p.reload();
  await p.getByText("Collegati ora").waitFor(); // resta collegato
  assert.equal(await p.evaluate(() => document.cookie.includes("spiccy_admin")), false);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  console.log((await p.locator(".admin").innerText()).slice(0, 600));
  if (process.env.DELETE) {
    for (const code of process.env.DELETE.split(",")) {
      await p.getByRole("button", { name: `Elimina ${code}` }).click();
      await p.getByRole("button", { name: "Tienilo" }).waitFor();
      await p.getByRole("button", { name: `Elimina ${code}` }).click();
      await p.getByText(code).first().waitFor({ state: "detached" });
      assert.equal((await (await fetch(`${BASE}/api/tables/${code}`)).json()).code, "not_found");
    }
    console.log("ELIMINATI", process.env.DELETE);
    console.log((await p.locator(".admin-list").innerText()).slice(0, 400));
  }
  await p.getByRole("button", { name: "Esci" }).click();
  await p.waitForURL(BASE + "/");
  await p.goto(BASE + "/admin");
  await p.getByLabel("Nome utente").waitFor();
  console.log("ADMIN OK");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
