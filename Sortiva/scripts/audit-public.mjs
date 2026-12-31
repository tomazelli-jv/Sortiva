import {
  chromium,
  webkit,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const root = (process.env.SORTIVA_QA_PORT === "5294" ? "http://127.0.0.1:5294" : "http://127.0.0.1:5293") + "",
  url = root + "/sorteio/fone-aura-prata",
  dir = "outputs/public-qa";
mkdirSync(dir, { recursive: true });
const sizes = [
  [320, 568],
  [360, 800],
  [390, 844],
  [412, 915],
  [768, 1024],
  [1366, 768],
  [1920, 1080],
];
let passed = 0;
const errors = [],
  metrics = [];
for (const engine of [chromium, webkit]) {
  const alternative = webkit
    .executablePath()
    .replace("webkit-2405", "webkit-2388");
  if (
    engine === webkit &&
    !existsSync(webkit.executablePath()) &&
    !existsSync(alternative)
  ) {
    console.log("WebKit indisponível", webkit.executablePath());
    continue;
  }
  const browser = await engine.launch(
    engine === chromium
      ? { channel: "chrome" }
      : {
          executablePath: existsSync(webkit.executablePath())
            ? webkit.executablePath()
            : alternative,
        },
  );
  try {
    for (const [width, height] of sizes) {
      const page = await browser.newPage({
        viewport: { width, height },
        locale: "pt-BR",
        hasTouch: width < 800,
        isMobile: width < 800,
      });
      page.setDefaultTimeout(8000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      const click = async (name) =>
        page.getByRole("button", { name, exact: true }).first().click();
      await page.goto(url);
      await page.locator(".slots button").first().waitFor();
      await page.waitForTimeout(300);
      const key = engine.name() + "-" + width;
      await page.screenshot({
        path: dir + "/" + key + ".png",
        fullPage: width > 950,
      });
      const m = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        min: Math.min(
          ...[...document.querySelectorAll(".slots button")].map((e) =>
            Math.min(e.clientWidth, e.clientHeight),
          ),
        ),
        count: document.querySelectorAll(".slots button").length,
        ms: Math.round(
          performance.getEntriesByType("navigation")[0]
            .domContentLoadedEventEnd,
        ),
        bar: document.querySelector(".basket").getBoundingClientRect().bottom,
        img: document.querySelector(".showcase img")?.naturalWidth,
        og: document.querySelector('meta[property="og:image"]')?.content,
      }));
      metrics.push({ key, ...m });
      console.log(key, JSON.stringify(m));
      assert.ok(
        m.overflow <= 1 &&
          m.min >= 42 &&
          m.img > 0 &&
          m.og?.includes("imagem=0"),
      );
      assert.equal(m.count, width <= 600 ? 30 : 50);
      if (width <= 950) assert.ok(m.bar <= height + 1);
      await click("002");
      await click("004");
      if (width < 950) {
        await page.locator(".picker").evaluate((e) => e.scrollIntoView());
        await page.waitForTimeout(300);
        await page.screenshot({ path: dir + "/" + key + "-selecao.png" });
      }
      assert.equal(
        await page
          .locator(".expand strong")
          .innerText()
          .then((s) => s.replace(/\s/g, "")),
        "R$10,00",
      );
      await click("002");
      await click("Próxima página");
      await page.locator("#ticket-" + m.count).waitFor();
      await page.selectOption(".findRow select", "selected");
      await page.locator("#ticket-4").waitFor();
      await page.selectOption(".findRow select", "free");
      await page.locator("#ticket-2").waitFor();
      assert.equal(await page.locator("[data-kind=sold].flash").count(), 0);
      await page.fill("input[type=search]", "999");
      await page.keyboard.press("Enter");
      await page.locator("#ticket-999").waitFor();
      await page.fill("input[type=search]", "000");
      await page.keyboard.press("Enter");
      await page.locator("#ticket-0").waitFor();
      assert.ok(await page.isDisabled("#ticket-0"));
      await click("Seleção automática");
      await click("+5");
      await click("Continuar");
      await page.locator("dialog[open]").waitFor();
      assert.match(await page.locator("dialog[open]").innerText(), /30,00/);
      if (width === 390)
        await page.screenshot({ path: dir + "/" + key + "-revisao.png" });
      await click("Fechar revisão");
      if (width <= 950) await page.locator('button[aria-description="Resumo da seleção"]').click();
      await click("Remover 004");
      await click("Limpar seleção");
      assert.ok(
        await page.getByRole("button", { name: "Continuar" }).isDisabled(),
      );
      await click("Ampliar imagem");
      await page.locator(".lightbox[open]").waitFor();
      await page.keyboard.press("ArrowRight");
      assert.match(await page.locator(".lightbox span").innerText(), /2 \/ 4/);
      await page.keyboard.press("Escape");
      await click("Compartilhar");
      assert.ok(
        (await page.locator("dialog[open] a").getAttribute("href")).includes(
          "wa.me",
        ),
      );
      await page.keyboard.press("Escape");
      if (width === 390) {
        await click("Escolher meus números");
        await page.fill('input[aria-label="Ir para página"]', "2");
        await page.keyboard.press("Enter");
        await page.locator("#ticket-30").waitFor();
        await page.setViewportSize({ width, height: 475 });
        await page.locator("input[type=search]").focus();
        await page.waitForTimeout(250);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
      passed++;
      await page.close();
    }
  } finally {
    await browser.close();
    writeFileSync(
      dir + "/metrics.json",
      JSON.stringify({ passed, errors, metrics }, null, 2),
    );
  }
}
assert.deepEqual(errors, []);
console.log("PASS", passed);
