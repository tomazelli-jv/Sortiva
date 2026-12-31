import {
  chromium,
  webkit,
  firefox,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const root =
  "http://127.0.0.1:" +
  (process.env.SORTIVA_QA_PORT === "5294" ? "5294" : "5293");
const dir = "outputs/visual9/";
mkdirSync(dir, { recursive: true });
for (const e of [chromium, webkit, firefox]) {
  const path = e.executablePath();
  const browser = await e.launch(
    e === chromium
      ? { channel: "chrome" }
      : {
          executablePath: existsSync(path)
            ? path
            : path
                .replace(/webkit-\d+/, "webkit-2388")
                .replace(/firefox-\d+/, "firefox-1572"),
        },
  );
  try {
    const page = await browser.newPage({
      reducedMotion: "reduce",
      hasTouch: true,
    });
    const errors = [];
    page.on("pageerror", (x) => errors.push(x.name));
    if (e === chromium)
      for (const [k, route] of Object.entries({
        home: "/",
        login: "/admin",
        buyer: "/meus-numeros",
        public: "/sorteio/fone-aura-prata",
        missing: "/pagina-ausente-qa",
      })) {
        await page.goto(root + route);
        await page.waitForTimeout(550);
        await page.addScriptTag({
          path: "outputs/qa/node_modules/axe-core/axe.min.js",
        });
        const issues = await page.evaluate(async () =>
          (await window.axe.run()).violations.map((x) => [
            x.id,
            x.impact,
            x.nodes.map((n) => n.target.join(" ")),
          ]),
        );
        console.log(k, JSON.stringify(issues).slice(0, 380));
        writeFileSync(dir + k + ".json", JSON.stringify(issues));
        assert.deepEqual(issues, []);
        await page.screenshot({ path: dir + k + ".png" });
      }
    await page.goto(root + "/sorteio/fone-aura-prata");
    await page.waitForSelector("#ticket-2");
    for (const [width, height] of [
      [320, 568],
      [360, 800],
      [390, 844],
      [412, 915],
      [430, 932],
      [768, 1024],
      [1024, 768],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(210);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        e.name() + width,
      );
      await page.screenshot({ path: dir + e.name() + width + ".png" });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const z of [1.25, 1.5, 2]) {
      const diff = await page.evaluate((z) => {
        document.body.style.zoom = String(z);
        return document.documentElement.scrollWidth - innerWidth;
      }, z);
      assert.ok(diff <= 1);
      console.log("zoom CSS", e.name(), z, diff);
    }
    await page.evaluate(() => (document.body.style.zoom = "1"));
    await page.keyboard.press("Tab");
    assert.ok(
      await page.evaluate(() => document.activeElement !== document.body),
    );
    assert.deepEqual(errors, []);
    console.log("PASS", e.name(), "12 dimensões e teclado");
  } finally {
    await browser.close();
  }
}
