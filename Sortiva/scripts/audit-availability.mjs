import { chromium } from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { DatabaseSync } from "node:sqlite";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = (/^qa9-\d+$/.test(process.env.SORTIVA_QA_DIR || "") ? "outputs/"+process.env.SORTIVA_QA_DIR : "outputs/public-demo") + "/state/v3/d1/miniflare-D1DatabaseObject";
const db = new DatabaseSync(
  join(
    dir,
    readdirSync(dir).find((n) => /^[0-9a-f]{64}\.sqlite$/.test(n)),
  ),
);
db.exec("PRAGMA busy_timeout=10000");
const initialOrders = db
  .prepare("SELECT count(*) AS n FROM numbered_orders")
  .get().n;
const initialCharges = db
  .prepare("SELECT count(*) AS n FROM pix_charges")
  .get().n;
const browser = await chromium.launch({ channel: "chrome" });
let inserted = false;
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto((process.env.SORTIVA_QA_PORT === "5294" ? "http://127.0.0.1:5294" : "http://127.0.0.1:5293") + "/sorteio/fone-aura-prata");
  await p.locator("#ticket-1").waitFor();
  const go = p.locator('input[aria-label="Ir para página"]');
  await go.fill("2");
  await go.press("Enter");
  for (const n of [91, 93, 94]) await p.click("#ticket-" + n);
  await p.waitForTimeout(550);
  const start = Date.now();
  db.exec(
    "INSERT INTO numbered_tickets(drawId,number,state) VALUES('isolated-demo',91,'blocked'),('isolated-demo',93,'blocked')",
  );
  inserted = true;
  await p.getByText(/Indisponíveis e removidos/).waitFor({ timeout: 14000 });
  assert.equal(await p.locator(".picks button").count(), 1);
  assert.match(await p.locator(".picks button").innerText(), /094/);
  assert.match(await p.locator(".expand strong").innerText(), /5,00/);
  console.log("PASS: conflitos e total corrigido", Date.now() - start, "ms");
  await p.screenshot({
    path: "outputs/public-qa/conflitos.png",
    fullPage: true,
  });
  await p.getByRole("button", { name: "Continuar" }).click();
  await p.locator("dialog[open]").waitFor();
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM numbered_orders").get().n,
    initialOrders,
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM pix_charges").get().n,
    initialCharges,
  );
  console.log("PASS: revisão sem pedido ou cobrança");
} finally {
  if (inserted)
    db.exec(
      "DELETE FROM numbered_tickets WHERE drawId='isolated-demo' AND number IN (91,93) AND state='blocked'",
    );
  db.close();
  await browser.close();
}
