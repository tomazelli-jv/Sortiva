import { chromium } from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { readCode } from "./buyer-demo.mjs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
export async function journey({
  db,
  url,
  pwd,
  secret,
  ok,
  request,
  reserve,
  sessions,
  maintenance,
  base,
  buyer,
}) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const a = await browser.newContext(),
      b = await browser.newContext();
    const post = async (ctx, path, body, headers = {}) => {
      const r = await ctx.request.post(url + path, {
        headers: { origin: url, ...headers },
        data: body,
      });
      assert.equal(
        r.status(),
        200,
        body.action + " " + body.op + " " + r.status(),
      );
      assert.ok(r.headers()["x-request-id"]);
      return body.op === "pdf"
        ? (await r.body()).subarray(0, 4).toString()
        : r.json();
    };
    const admin = (action, extra = {}) =>
      post(
        a,
        "/api",
        { action, ...extra },
        { "x-admin-key": "Bearer " + (action === "login" ? pwd : "session") },
      );
    await admin("login");
    const { id } = await admin("numbered", {
      op: "publish",
      config: { ...base, count: 1000 },
    });
    const { item } = await admin("numbered", { op: "view", id });
    const p = await b.newPage();
    await p.goto(url + "/sorteio/" + item.slug);
    await p.click("#ticket-2");
    await p.click(".payRow button.purple");
    await p.getByText("Identificar comprador", { exact: true }).first().click();
    for (const [k, v] of Object.entries(buyer)) {
      const f = p.locator("[name=" + k + "]").last();
      if (v === true) await f.check();
      else await f.fill(v);
    }
    const next = p.locator(".checkoutCard button.purple");
    await next.click();
    await p.getByText("Editar dados", { exact: true }).waitFor();
    await next.click();
    await p.waitForSelector(".payPix img");
    const code = await p.innerText(".orderRef");
    const oid = db
      .prepare("select orderId from order_details where code=?")
      .get(code).orderId;
    db.prepare("update pix_mock set status='RECEIVED',paid=? where ref=?").run(
      Date.now(),
      oid,
    );
    db.prepare("update pix_control set due=0 where orderId=?").run(oid);
    globalThis.qaPhase = "H";
    const dashboard = () => admin("admin", { op: "dashboard", period: 6 });
    const [reconcile] = await Promise.all([
      maintenance(),
      dashboard(),
      dashboard(),
    ]);
    globalThis.qaPhase = "";
    assert.ok(reconcile.ok);
    await p.waitForSelector(".receipt");
    await maintenance();
    assert.equal((await dashboard()).metrics.gross, 500);
    assert.equal(
      db
        .prepare("select count(*) n from numbered_audit where action='paid'")
        .get().n,
      1,
    );
    ok("04 e H · conciliação sem webhook, painel simultâneo, venda única");
    const area = (ctx, op, extra = {}) =>
      post(
        ctx,
        "/api/pedidos/area",
        { op, ...extra },
        { "x-sortiva": "buyer" },
      );
    assert.equal(await area(b, "pdf", { code }), "%PDF");
    const c = await browser.newContext();
    await area(c, "list");
    const otp = await area(c, "request", {
      cpf: buyer.cpf,
      phone: buyer.phone,
    });
    await area(c, "confirm", {
      request: otp.request,
      otp: readCode(db, secret, otp.request),
    });
    assert.deepEqual((await area(c, "detail", { code })).order.numbers, [2]);
    await area(c, "logout");
    await c.close();
    ok("03 · recuperação em outro navegador e saída");
    await admin("numbered", { op: "close", id, version: item.version });
    const draw = (op) => admin("draw", { op, id });
    assert.equal((await draw("prepare")).stats.total, 1);
    const result = await draw("start");
    await wait(Math.max(0, result.ends - Date.now() + 100));
    assert.equal((await draw("pulse")).target.number, 2);
    await draw("publish");
    assert.ok((await area(b, "detail", { code })).order.won);
    assert.equal(await draw("pdf"), "%PDF");
    ok("01 · compra, comprovante, publicação, área do contemplado e PDF");
    const [s, t] = await sessions(2);
    const first = await request(reserve("a", [17]), s);
    assert.equal(first.http, 200);
    db.exec(
      "update numbered_orders set expires=created+1 where drawId='a';update pix_control set due=0",
    );
    await wait(60);
    await maintenance();
    assert.equal((await request(reserve("a", [17], 0, 2), t)).http, 200);
    ok("02 · expiração, conferência e nova reserva");
    globalThis.qaPhase = "A";
    const views = await Promise.all(
      Array.from({ length: 100 }, async () => {
        const r = await fetch(url + "/api/publico/a");
        await r.json();
        return r.status;
      }),
    );
    globalThis.qaPhase = "";
    assert.ok(views.every((x) => x === 200));
    assert.deepEqual(db.prepare("pragma foreign_key_check").all(), []);
    ok("A · 100 consultas de disponibilidade");
    const bad = await fetch(url + "/api", { method: "POST", body: "{" });
    assert.equal(bad.status, 400);
    assert.ok(bad.headers.get("x-request-id"));
    await admin("logout");
    ok("JSON inválido, rastreio e saída administrativa");
  } finally {
    await browser.close();
  }
}
