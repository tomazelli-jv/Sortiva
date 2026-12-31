import { chromium } from "../outputs/qa/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const url = (process.env.SORTIVA_QA_PORT === "5294" ? "http://127.0.0.1:5294" : "http://127.0.0.1:5293") + "/sorteio/fone-aura-prata";
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  });
  await page.goto(url);
  await page.locator("#ticket-2").waitFor();
  const cdp = await page.context().newCDPSession(page);
  for (const [type, x] of [
    ["touchStart", 240],
    ["touchMove", 142],
    ["touchEnd", 0],
  ]) {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 170 }] : [],
    });
  }
  await page
    .locator(
      '.gallery .thumbs button[aria-pressed="true"][aria-label="Ver foto 2"]',
    )
    .waitFor({ timeout: 5000 });
  console.log("PASS swipe");
  await page.route("**/api/publico/fone-aura-prata", async (route) => {
    const res = await route.fetch();
    const data = await res.json();
    data.info.title = "A".repeat(80);
    data.info.description = "Detalhes do prêmio ".repeat(100);
    await route.fulfill({ response: res, json: data });
  });
  await page.click("#ticket-2");
  await page.locator("h1").getByText("A".repeat(80)).waitFor({ timeout: 6500 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= 320));
  console.log("PASS textos extensos");
  await page.route("**/api/publico/*?imagem=*", (r) => r.abort());
  await page.reload();
  await page.locator(".gallery .missing").first().waitFor({ timeout: 5000 });
  console.log("PASS imagem indisponível");
} finally {
  await browser.close();
}
