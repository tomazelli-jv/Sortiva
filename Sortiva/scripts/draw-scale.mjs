import {frames91} from "./frames91.mjs"
import {
  chromium,
  webkit,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { seedDraw } from "./draw-demo.mjs";
import { mkdirSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
export async function scale({ db, url, pwd, ok }) {
  const dir = "outputs/draw8/";
  mkdirSync(dir, { recursive: true });
  const sizes = [
    [320, 568],
    [360, 800],
    [390, 844],
    [412, 915],
    [768, 1024],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
  ];
  const seed = seedDraw(db, 100000, { cover: true });
  const samples = [2, 5, 10, 50, 100, 500, 1000, 10000].map((n) =>
    seedDraw(db, n),
  );
  const errors = [];
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium
        ? { channel: "chrome" }
        : {
            executablePath: existsSync(webkit.executablePath())
              ? webkit.executablePath()
              : webkit.executablePath().replace("webkit-2405", "webkit-2388"),
          },
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      page.setDefaultTimeout(90000);
      page.on("dialog", (d) => d.accept());
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text().slice(0, 200));
      });
      page.on("response", (r) => {
        if (r.status() >= 500) {
          const op = r.request().postDataJSON()?.op;
          errors.push(r.status() + " " + op + " " + new URL(r.url()).pathname);
          r.text()
            .then((txt) =>
              console.log("HTTP", r.status(), op, txt.slice(0, 180)),
            )
            .catch(() => console.log("Interrupted", op));
        }
      });
      const go = async (id) => page.goto(url + "/apuracao?id=" + id);
      const snap = (name) =>
        page.screenshot({
          path: dir + engine.name() + "-" + name + ".png",
          fullPage: true,
        });
      const visit = async (id) => {
        await go(id);
        await page.waitForSelector(".people8 tbody tr");
      };
      await go(samples[0].id);
      await page.fill("input[type=password]", pwd);
      await page.getByText("Entrar", { exact: true }).click();
      await page.waitForSelector(".people8 tbody tr");
      for (let i = 0; i < samples.length; i++) {
        if (i) await visit(samples[i].id);
        const [width, height] = sizes[i];
        await page.setViewportSize({ width, height });
        await page.getByText("Modo apresentação", { exact: true }).click();
        await page.waitForSelector(".stage8 canvas");
        const metrics = await page.evaluate(() => [
          document.documentElement.scrollWidth - innerWidth,
          document.querySelectorAll(".stage8 *").length,
          document.querySelector("canvas").getBoundingClientRect().width,
        ]);
        assert.ok(metrics[0] <= 1 && metrics[1] < 30 && metrics[2] > 200);
        await snap("roleta-" + width);
        console.log("roleta", engine.name(), width, metrics);
      }
      ok(
        engine.name() +
          " · acesso direto autenticado, roleta em oito resoluções",
      );
      await page.setViewportSize({ width: 390, height: 844 });
      const t = Date.now();
      await visit(seed.id);
      console.log("100k preparação e tabela", Date.now() - t);
      await snap("100k-conferencia");await frames91(page,engine,"mobile","idle");
      if (engine === chromium) {
        await page.getByText("Modo apresentação", { exact: true }).click();
        const start = Date.now();
        await page.getByText("Iniciar sorteio", { exact: true }).click();
        globalThis.qaPhase = "I";
        await page.waitForTimeout(250);
        const reads = await Promise.all(
          Array.from({ length: 5 }, async () => {
            const r = await fetch(url + "/api/publico/" + seed.slug);
            await r.text();
            return r.status;
          }),
        );
        globalThis.qaPhase = "";
        assert.deepEqual(reads, [200, 200, 200, 200, 200]);
        await page.waitForSelector(".count8:not(:empty)");
        console.log("100k apuração D1", Date.now() - start);
        console.log("reload @", Date.now());
        await page.reload();
        await page.waitForSelector(".stage8 canvas");
      } else
        await page.getByText("Reproduzir sorteio", { exact: true }).click();
      await page.waitForTimeout(4650);
      await snap("100k-giro");
      const frames=await frames91(page,engine,"mobile");
      console.log(engine.name(), "100k fps e DOM", frames);
      await page.waitForSelector(".gold8", { timeout: 30000 });
      const outcome = db
        .prepare("select number,total from draw_official where drawId=?")
        .get(seed.id);
      assert.equal(outcome.total, 100000);
      assert.equal(
        await page.locator(".gold8").innerText(),
        "Nº " + String(outcome.number).padStart(5, "0"),
      );
      await page.waitForTimeout(550);
      await snap("100k-vitoria");
      ok(engine.name() + " · 100 mil no celular com mesmo número oficial");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
}
