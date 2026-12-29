import {
  chromium,
  webkit,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { seedAdmin } from "./admin-demo.mjs";
import { unzipSync, strFromU8 } from "fflate";
import { PDFDocument } from "pdf-lib";
export async function auditAdmin({ db, secret, url, pwd, ok }) {
  seedAdmin(db, secret);
  const dir = "outputs/admin7/";
  mkdirSync(dir, { recursive: true });
  let cookie = "";
  const api = (b = {}, origin = url) =>
    fetch(url + "/api", {
      method: "POST",
      headers: {
        origin,
        cookie,
        "Content-Type": "application/json",
        "x-admin-key": "Bearer " + (b.action === "login" ? pwd : "session"),
      },
      body: JSON.stringify({
        action: "admin",
        period: 6,
        op: "dashboard",
        ...b,
      }),
    });
  assert.equal((await api()).status, 403);
  assert.equal((await api({ op: "table", format: "csv" })).status, 403);
  ok("proteção de indicadores e exportações");
  const login = await api({ action: "login" });
  assert.equal(login.status, 200);
  cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await api({}, "https://example.invalid")).status, 403);
  assert.equal((await api({ op: "table", sort: "x;drop" })).status, 400);
  ok("sessão, origem e filtros");
  const res = await api(),
    dash = await res.json();
  assert.equal(res.status, 200, JSON.stringify(dash).slice(0, 90));
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.ok(!JSON.stringify(dash).includes(secret));
  const direct = db
    .prepare(
      "select sum(amount) gross,count(*) payments from numbered_orders where paid is not null and id like 'demo7-%'",
    )
    .get();
  const filtered = await (await api({ source: "mock" })).json();
  assert.equal(filtered.metrics.gross, direct.gross);
  assert.equal(filtered.metrics.payments, direct.payments);
  ok("faturamento e pagamentos conferidos diretamente no banco");
  const firstPage = await (await api({ op: "table", report: 2 })).json();
  const person = firstPage.rows[0]._person;
  const profile = await (await api({ op: "profile", person })).json();
  assert.ok(profile.groups.length > 0);
  const firstOrders = await (
    await api({ op: "table", report: 1, sort: "Criação", page: 0 })
  ).json();
  const secondOrders = await (
    await api({ op: "table", report: 1, sort: "Criação", page: 1 })
  ).json();
  assert.equal(firstOrders.rows.length, 10);
  assert.ok(
    secondOrders.rows.every(
      (r) => !firstOrders.rows.some((x) => x.Código === r.Código),
    ),
  );
  ok("participações, ordenação e paginação sem sobreposição");
  const config = await (await api({ op: "settings" })).json();
  const before = db
    .prepare("select config from numbered_draws where id='demo7-0'")
    .get();
  assert.equal(
    (await api({ ...config.settings, minutes: "22", op: "save" })).status,
    200,
  );
  assert.equal(
    (await (await api({ op: "settings" })).json()).settings.minutes,
    "22",
  );
  assert.deepEqual(
    db.prepare("select config from numbered_draws where id='demo7-0'").get(),
    before,
  );
  ok("configuração sem alteração retroativa");
  for (let report = 0; report <= 6; report++) {
    const r = await api({ op: "table", report });
    const table = await r.json();
    assert.equal(r.status, 200, "relatório " + report);
    assert.ok(table.count > 0);
    assert.equal(table.metrics.gross, dash.metrics.gross);
    ok("relatório " + report);
  }
  for (const format of ["xlsx", "csv", "pdf"]) {
    const r = await api({ op: "table", report: 0, format });
    assert.equal(r.status, 200);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (format === "pdf")
      assert.ok((await PDFDocument.load(bytes)).getPageCount());
    if (format === "xlsx")
      assert.match(
        strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]),
        /autoFilter/,
      );
    if (format === "csv")
      assert.match(new TextDecoder().decode(bytes), /Bruto/);
    writeFileSync(dir + "vendas." + format, bytes);
    ok("exportação " + format);
  }
  await api({ action: "logout" });
  assert.equal((await api()).status, 403);
  ok("revogação");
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
      const page = await browser.newPage(),
        errors = [];
      page.setDefaultTimeout(14000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text().slice(0, 160));
      });
      page.on("response", (r) => {
        if (r.status() >= 400)
          errors.push(r.status() + " " + new URL(r.url()).pathname);
      });
      await page.goto(url + "/admin");
      await page.fill("input[type=password]", pwd);
      await page.getByText("Entrar", { exact: true }).click();
      const ready = async () => {
        await page.locator(".skeleton7").waitFor({ state: "hidden" });
        assert.equal(await page.locator("[role=alert]").count(), 0);
      };
      await page.waitForSelector(".plot7");
      for (const [width, height] of [
        [1366, 768],
        [320, 568],
        [360, 800],
        [390, 844],
        [412, 915],
        [768, 1024],
        [1920, 1080],
      ]) {
        await page.setViewportSize({ width, height });
        const snap = async (name) => {
          await ready();
          assert.ok(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= innerWidth + 1 &&
                [...document.querySelectorAll(".plot7")].every(
                  (el) => el.clientWidth <= el.parentElement.clientWidth,
                ),
            ),
            name + " " + width,
          );
          if ([1366, 390].includes(width) || name === "dashboard")
            await page.screenshot({
              path: dir + engine.name() + "-" + width + "-" + name + ".png",
              fullPage: true,
            });
        };
        const nav = async (i) => {
          if (width <= 850) await page.locator(".top7 button").first().click();
          await page.locator(".sidebar7 button").nth(i).click();
          await ready();
        };
        await snap("dashboard");
        if ([1366, 390].includes(width)) {
          if (width <= 850) {
            await page.locator(".top7 button").first().click();
            await snap("menu");
            await page.keyboard.press("Escape");
          }
          await page.getByLabel("Período", { exact: true }).selectOption("6");
          await snap("filtros");
          await page.getByLabel("Sorteio", { exact: true }).selectOption("ui");
          await snap("vazio");
          await page.getByText("Limpar filtros", { exact: true }).click();
          await ready();
          for (const i of [2, 3, 4, 5, 6, 7]) {
            await nav(i);
            await snap(
              [
                "",
                "",
                "pedidos",
                "participantes",
                "financeiro",
                "relatorios",
                "historico",
                "configuracoes",
              ][i],
            );
            if (i === 2) {
              await page.getByText("Detalhes", { exact: true }).first().click();
              await page.waitForSelector(".overlay7");
              await snap("detalhes");
              await page.keyboard.press("Escape");
            }
            if (i === 4) {
              await page.getByText("Transações", { exact: true }).click();
              await snap("transacoes");
            }
          }
          await nav(0);
          await page.waitForSelector(".plot7");
        }
        ok(engine.name() + " " + width + "×" + height);
      }
      assert.deepEqual(errors, []);
      ok(engine.name() + " console limpo");
    } finally {
      await browser.close();
    }
  }
}
