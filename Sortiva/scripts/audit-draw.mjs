import { seedDraw, sha } from "./draw-demo.mjs";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { PDFDocument } from "pdf-lib";
import {
  chromium,
  webkit,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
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
export async function auditDraw({ db, url, pwd, ok, restart }) {
  const fetchApi = (body, cookie = "", origin = url) =>
    fetch(url + "/api", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-key": "Bearer " + (body.action === "login" ? pwd : "session"),
        cookie,
        origin,
      },
      body: JSON.stringify(body),
    });
  const login = async () => {
    const r = await fetchApi({ action: "login" });
    assert.equal(r.status, 200);
    return r.headers.get("set-cookie").split(";")[0];
  };
  const one = await login(),
    two = await login();
  const api = async (id, op, extra = {}, cookie = one, status = 200) => {
    const r = await fetchApi({ action: "draw", id, op, ...extra }, cookie);
    if (r.status !== status)
      throw Error(
        op + " HTTP " + r.status + " " + (await r.text()).slice(0, 160),
      );
    assert.match(r.headers.get("cache-control"), /no-store/);
    return ["csv", "pdf"].includes(op)
      ? new Uint8Array(await r.arrayBuffer())
      : r.json();
  };
  const query = (sql, ...args) => db.prepare(sql).get(...args),
    run = (sql, ...args) => db.prepare(sql).run(...args);
  const good = seedDraw(db, 20, {
    groups: [10, 5, 3, 2],
    capacity: 1000,
    cover: true,
  });
  const bad = seedDraw(db, 5, { capacity: 25 });
  run(
    "update pix_control set state='review',refunded=100,reason='Devolução parcial' where orderId=?",
    bad.buyers[0].oid,
  );
  run(
    "update pix_control set state='refunded',refunded=gross where orderId=?",
    bad.buyers[1].oid,
  );
  run(
    "update order_details set name='Anonimizado' where orderId=?",
    bad.buyers[2].oid,
  );
  await api(good.id, "start", {}, "", 403);
  assert.equal(
    (
      await fetchApi(
        { action: "draw", id: good.id, op: "start" },
        one,
        "https://invalid.test",
      )
    ).status,
    403,
  );
  await api(good.id, "start", { winner: 8 }, one, 400);
  ok("autorização, origem e recusa de escolha manual");
  const empty = seedDraw(db, 0, { capacity: 10 });
  await api(empty.id, "start", {}, one, 409);
  const badStats = await api(bad.id, "prepare");
  assert.equal(badStats.ready, false);
  assert.equal(badStats.stats.total, 2);
  await api(bad.id, "start", {}, one, 409);
  ok(
    "zero elegíveis, devolução parcial e integral, ficha incompleta e bloqueio",
  );
  const open = seedDraw(db, 2, { open: true, capacity: 10 });
  run(
    "insert into numbered_tickets(drawId,number,state) values(?,9,'blocked')",
    open.id,
  );
  await api(open.id, "start", {}, one, 409);
  const create = Date.now() - 1000,
    oid = crypto.randomUUID(),
    person = sha(oid);
  run(
    "insert into numbered_orders values(?,?,?,500,'pending',?,?,null)",
    oid,
    open.id,
    person,
    create,
    create + 600000,
  );
  const rules = query(
    "select json_extract(config,'$.rules') rules from numbered_draws where id=?",
    open.id,
  ).rules;
  run(
    "insert into order_details values(?,?,?,?,?,?,?,?,null,'manual',1,500,'[4]',1,?,?,null,'demo',1)",
    oid,
    "SV-" + sha(oid).slice(0, 16).toUpperCase(),
    oid,
    oid,
    oid,
    "Pedro Ramos",
    "***.***.***-99",
    "(**) *****-****",
    sha(rules),
    create,
  );
  run(
    "insert into pix_control(orderId,provider,due) values(?,'mock',?)",
    oid,
    Date.now() + 1000000,
  );
  run(
    "update pix_charges set externalId=? where orderId=?",
    "demo8_" + oid,
    oid,
  );
  const pend = await api(open.id, "prepare");
  assert.equal(pend.stats.reserved, 1);
  assert.equal(pend.stats.blocked, 1);
  const close = fetchApi(
    { action: "numbered", op: "close", id: open.id, version: 1 },
    one,
  );
  run(
    "update pix_control set state='received',gross=500,net=480,checked=? where orderId=?",
    Date.now(),
    oid,
  );
  assert.equal((await close).status, 200);
  assert.equal((await api(open.id, "prepare")).stats.total, 3);
  ok("D · confirmação concorrente ao fechamento, reserva e bloqueio");
  const p = await api(good.id, "prepare"),
    people = await api(good.id, "people");
  assert.equal(p.ready, true);
  assert.deepEqual(
    people.rows.map((r) => r.qty),
    [10, 5, 3, 2],
  );
  assert.equal((await api(good.id, "people", { q: "009" })).count, 1);
  assert.match(
    new TextDecoder().decode(await api(good.id, "csv")),
    /50,000000/,
  );
  ok("20 índices, consulta por número, pesos 10/5/3/2 e CSV");
  const gross = query(
    "select sum(amount) gross from numbered_orders where paid is not null",
  ).gross;
  const requests = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      api(good.id, "start", {}, i % 2 ? one : two),
    ),
  );
  const selected = query("select * from draw_official where drawId=?", good.id);
  assert.equal(new Set(requests.map((x) => x.ref)).size, 1);
  assert.equal(selected.ref, requests[0].ref);
  assert.equal(
    query("select count(*) n from draw_entries where run=?", selected.ref).n,
    20,
  );
  assert.ok(requests.every((x) => !x.target && !x.nonce));
  assert.equal(query("select count(*) n from draw_results").n, 1);
  ok("A e C · 20 requisições em duas sessões, um resultado");
  assert.throws(() =>
    run("update numbered_draws set winner=45 where id=?", good.id),
  );
  assert.throws(() =>
    run("delete from draw_entries where run=?", selected.ref),
  );
  assert.throws(() =>
    run("update draw_results set idx=2 where run=?", selected.ref),
  );
  assert.throws(() =>
    run(
      "insert into draw_entries values(?,21,501,'a','a','b','c',1)",
      selected.ref,
    ),
  );
  await api(good.id, "publish", {}, one, 409);
  await api(open.id, "start", {}, two, 409);
  ok("H · imutabilidade e trava global de execução");
  const publicPath = "/sorteio/" + good.slug,
    readPublic = async () => {
      const r = await fetch(url + "/api/publico/" + good.slug);
      assert.equal(r.status, 200);
      return r.json();
    };
  assert.ok(!JSON.stringify(await readPublic()).includes(selected.ref));
  const buyer = async (v) => {
    const r = await fetch(url + "/api/pedidos/area", {
      method: "POST",
      headers: {
        "x-sortiva": "buyer",
        cookie: "sortiva_order=" + v.session,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ op: "detail", code: v.code }),
    });
    assert.equal(r.status, 200);
    return (await r.json()).order;
  };
  const win = good.buyers.find((x) => x.oid === selected.orderId),
    lost = good.buyers.find((x) => x !== win);
  assert.equal((await buyer(win)).winner, null);
  const check = await api(good.id, "pulse");
  assert.equal(check.ref, selected.ref);
  url = await restart();
  assert.equal((await api(good.id, "pulse")).ref, selected.ref);
  ok("E · resposta perdida e reinicialização do Worker preservam o resultado");
  await sleep(Math.max(0, selected.ends - Date.now() + 50));
  const done = await api(good.id, "pulse");
  assert.equal(done.target.number, selected.number);
  assert.equal(
    sha(
      JSON.stringify([
        "sortiva-v1",
        done.ref,
        done.ends,
        done.hash,
        String(selected.number),
        done.nonce,
      ]),
    ),
    done.commitment,
  );
  assert.equal((await buyer(win)).winner, null);
  const before = await readPublic();
  assert.ok(!JSON.stringify(before).includes(selected.label));
  assert.equal((await fetch(url + publicPath + "/resultado")).status, 404);
  const html = await (await fetch(url + publicPath)).text();
  assert.ok(!html.includes(selected.ref) && !html.includes(selected.label));
  ok(
    "G · resultado oculto na API pública, HTML e comprador antes da publicação",
  );
  for (let i = 0; i < 3; i++)
    assert.deepEqual((await api(good.id, "replay")).target, done.target);
  assert.equal((await api(good.id, "start")).ref, done.ref);
  assert.equal(
    query(
      "select sum(amount) gross from numbered_orders where paid is not null",
    ).gross,
    gross,
  );
  ok("F · três reproduções, mesma decisão e faturamento intacto");
  const published = await api(good.id, "publish");
  assert.equal((await api(good.id, "publish")).published, published.published);
  assert.equal((await buyer(win)).won, true);
  assert.equal((await buyer(lost)).won, false);
  assert.equal((await readPublic()).winner, selected.number);
  const publicHtml = await (
    await fetch(url + publicPath + "/resultado")
  ).text();
  assert.ok(
    publicHtml.includes(selected.ref) &&
      !publicHtml.includes(selected.orderId) &&
      !publicHtml.includes(selected.buyer),
  );
  const pdf = await api(good.id, "pdf");
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
  writeFileSync(dir + "apuracao.pdf", pdf);
  ok(
    "publicação idempotente, comprador vencedor, não contemplado, privacidade e PDF",
  );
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
      const video = engine === chromium;
      const context = await browser.newContext({
        viewport: { width: 1366, height: 768 },
        ...(video
          ? {
              recordVideo: {
                dir: dir + "video",
                size: { width: 1366, height: 768 },
              },
            }
          : {}),
      });
      await context.addCookies([
        { url, name: "sortiva_admin", value: one.split("=")[1] },
      ]);
      const page = await context.newPage(),
        errors = [];
      page.setDefaultTimeout(20000);
      page.on("dialog", (d) => d.accept());
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text().slice(0, 180));
      });
      page.on("requestfailed", (r) =>
        console.log(
          "requestfailed",
          r.method(),
          new URL(r.url()).pathname,
          r.failure()?.errorText,
        ),
      );
      page.on("response", (r) => {
        if (r.status() >= 400)
          errors.push(r.status() + " " + new URL(r.url()).pathname);
      });
      const snap = async (name, fullPage = true) =>
        page.screenshot({
          path: dir + engine.name() + "-" + name + ".png",
          fullPage,
        });
      const visit = async (id) => {
        await page.goto(url + "/apuracao?id=" + id);
        await page.waitForSelector(".people8");
        await page.waitForSelector(".people8 tbody tr");
      };
      const fresh = seedDraw(db, video ? 20 : 700, {
        capacity: 1000,
        groups: video ? [10, 5, 3, 2] : undefined,
        cover: true,
      });
      await visit(fresh.id);
      await page.waitForSelector(".people8 tbody tr");
      await snap("preparacao");
      await page.getByText("Modo apresentação", { exact: true }).click();
      await page.waitForSelector(".stage8 canvas");
      await snap("repouso");
      await page.getByLabel("Ativar som").click();
      await page.getByText("Iniciar sorteio", { exact: true }).click();
      await page.waitForSelector(".count8:not(:empty)");
      await snap("contagem");
      const live = query(
        "select * from draw_official where drawId=?",
        fresh.id,
      );
      await sleep(4600);
      await snap("giro");
      if (!video) {
        await page.reload();
        await page.waitForSelector(".stage8 canvas");
        assert.equal(
          query("select ref from draw_official where drawId=?", fresh.id).ref,
          live.ref,
        );
        ok("B · recarga durante o giro");
      }
      const frames = await page.evaluate(
        () =>
          new Promise((resolve) => {
            let frames = 0;
            const start = performance.now();
            function tick(t) {
              frames++;
              if (t - start > 1100)
                resolve([
                  Math.round((frames * 1000) / (t - start)),
                  document.querySelectorAll(".stage8 *").length,
                ]);
              else requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          }),
      );
      console.log(engine.name(), "fps, elementos", frames);
      await sleep(Math.max(0, live.ends - Date.now() - 970));
      await snap("freio");
      await page.waitForSelector(".stopped8");
      await snap("parada");
      await page.waitForSelector(".curtain8");
      await snap("vitoria");
      assert.ok(
        await page
          .locator(".curtain8 .result8")
          .evaluate((e) => e.scrollHeight < innerHeight),
      );
      assert.equal(
        await page.locator(".gold8").textContent(),
        "Nº " + String(live.number).padStart(3, "0"),
      );
      await page.getByText("Voltar à apuração").click();
      await snap("administrativo");
      await page.getByText("Publicar resultado", { exact: true }).click();
      await page.waitForSelector(".result8 a");
      ok(
        engine.name() +
          " · trajetória, revelação e publicação, " +
          fresh.buyers.length +
          " compradores",
      );
      await visit(bad.id);
      await snap("pendencias");
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await visit(fresh.id);
        await page.waitForSelector(".gold8");
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await page.goto(url + publicPath + "/resultado");
        await page.waitForSelector(".gold8");
        await snap("publico-" + width);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        ok(
          engine.name() +
            " " +
            width +
            "×" +
            height +
            " · administrativo e público",
        );
      }
      await page.setViewportSize({ width: 390, height: 844 });
      for (const [v, name] of [
        [win, "comprador-vencedor"],
        [lost, "comprador-nao-contemplado"],
      ]) {
        await context.addCookies([
          { url, name: "sortiva_order", value: v.session },
        ]);
        await page.goto(url + "/meus-numeros");
        await page.getByText("Ver resultado", { exact: true }).first().click();
        await page.waitForSelector("#result");
        await snap(name);
        assert.equal(
          await page.locator("#result.won").count(),
          v === win ? 1 : 0,
        );
      }
      assert.deepEqual(errors, []);
      ok(engine.name() + " · comprador, console e respostas HTTP");
      await context.close();
    } finally {
      await browser.close();
    }
  }
}
