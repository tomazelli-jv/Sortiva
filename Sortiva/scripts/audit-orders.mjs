import { orderRequest } from "../app/order-request.ts";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { serve91 } from "./runtime91.mjs";
import { digest } from "../app/spin.ts";
import { empty } from "../app/numbered.ts";
const dir = "outputs/orders-" + Date.now()+"-"+process.pid;
mkdirSync(dir, { recursive: true });
const args = [
  "--import",
  "./scripts/sites-env.mjs",
  "./node_modules/wrangler/bin/wrangler.js",
];
const state = ["--local", "--persist-to", dir + "/state"];
execFileSync(process.execPath, [
  ...args,
  "d1",
  "execute",
  "DB",
  "--config",
  "wrangler.local.json",
  ...state,
  "--file",
  "scripts/init-local.sql",
]);
const db = new DatabaseSync(
  dir +
    "/state/" +
    readdirSync(dir + "/state", { recursive: true }).find(
      (f) => f.endsWith(".sqlite") && !f.includes("metadata"),
    ),
);
db.exec("PRAGMA busy_timeout=8000");
const pwd = crypto.randomUUID(),
  secret = crypto.randomUUID();
const base = {
  ...empty,
  title: "Fone Aura Pro",
  description: "Sorteio de teste",
  prize: "Fone",
  price: 500,
  opens: "2020-01-01T10:00",
  closes: "2099-01-01T10:00",
  scheduled: "2099-01-02T10:00",
  rules: "Teste de homologação",
  max: 10,
  count: 100000,
};
for (const slug of ["a", "b", "c", "d", "e", "f", "g", "x", "ui"]) {
  const config = {
    ...base,
    limit: slug === "d" ? 5 : 0,
    ...(slug === "f" ? { count: 4, max: 4 } : {}),
    ...(slug === "ui"
      ? {
          count: 1000,
          cover:
            "data:image/jpeg;base64," +
            readFileSync("scripts/demo-images/0.jpg").toString("base64"),
        }
      : {}),
  };
  db.prepare(
    "INSERT INTO numbered_draws(id,status,version,updated,action,config) VALUES(?,'published',1,?,'publish',?)",
  ).run(slug, Date.now(), JSON.stringify(config));
  db.prepare("UPDATE numbered_links SET slug=? WHERE drawId=?").run(slug, slug);
}
let url, worker;
async function start() {
  worker = await serve91(dir + "/state", {
    ADMIN_SHA256: await digest(pwd),
    CHECKOUT_SECRET: secret,
    SORTIVA_STAGE: "homologacao",
    ...(process.argv.includes("--pix")
      ? {
          PAYMENT_PROVIDER: "mock",
          LOCAL_PIX: "isolated-demo",
          OTP_PROVIDER: "demo",
          PAYMENT_ENVIRONMENT: "local",
        }
      : {}),
  });
  url = worker.url;
}
function cpf(i) {
  let s = String(100000000 + i);
  for (const n of [9, 10])
    s +=
      ((Array.from(s).reduce((acc, d, k) => acc + Number(d) * (n + 1 - k), 0) *
        10) %
        11) %
      10;
  return s;
}
const buyer = {
  name: "Cliente Teste",
  cpf: cpf(1),
  phone: "11987654321",
  confirmation: "11987654321",
  email: "qa@example.invalid",
  rules: true,
  privacy: true,
};
const results = [];
function ok(label) {
  results.push(label);
  console.log("PASS", results.length, label);
}
async function request(body, cookie = "") {
  const r = await orderRequest(
    url + "/api/pedidos",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-sortiva": "checkout",
        Cookie: cookie,
      },
      body: JSON.stringify(body),
    },
    (status) => console.log("Reenvio HTTP", status, body.slug, body.op),
  );
  if (r.status >= 500)
    console.log("Falha", body.slug, r.status, r.headers.get("content-type"));
  const data = await r.json().catch(() => ({ error: "HTTP " + r.status }));
  return {
    ...data,
    http: r.status,
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
const reserve = (slug, manual, auto = 0, i = 1) => ({
  op: "reserve",
  slug,
  manual,
  auto,
  unit: 500,
  total: (manual.length + auto) * 500,
  minutes: 10,
  regulation: base.rules,
  key: crypto.randomUUID(),
  buyer: { ...buyer, cpf: cpf(i) },
});
const get = (slug, cookie, code) =>
  request({ op: "recover", slug, code }, cookie);
const sessions = async (n) =>
  Promise.all(
    Array.from({ length: n }, async () => {
      const r = await get("a");
      assert.ok(r.cookie, "session " + r.http);
      return r.cookie;
    }),
  );
const count = (slug) =>
  db.prepare("SELECT count(*) n FROM numbered_orders WHERE drawId=?").get(slug)
    .n;
const tickets = (slug) =>
  db.prepare("SELECT count(*) n FROM numbered_tickets WHERE drawId=?").get(slug)
    .n;
function summary(rows) {
  return JSON.stringify(
    rows.reduce((all, r) => ({ ...all, [r.http]: (all[r.http] || 0) + 1 }), {}),
  );
}
const maintenance = async () =>
  fetch(url + "/api/pedidos", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-sortiva": "checkout",
      "x-maintenance": await digest("maintenance:" + secret),
    },
    body: '{"op":"maintenance"}',
  });
try {
  await start();
  if (
    process.argv.includes("--stable") ||
    process.argv.includes("--long") ||
    process.argv.includes("--history")
  ) {
    const suite = process.argv.includes("--history")
      ? "history91"
      : "stability91";
    await (
      await import("./" + suite + ".mjs")
    ).run({
      db,
      url,
      secret,
      pwd,
      ok,
      request,
      reserve,
      get,
      sessions,
      maintenance,
      base,
      buyer,
      dir,
    });
  } else if (process.argv.includes("--journey")) {
    await (
      await import("./journey9.mjs")
    ).journey({
      db,
      url,
      pwd,
      secret,
      ok,
      request,
      reserve,
      get,
      sessions,
      maintenance,
      base,
      buyer,
    });
  } else if (process.argv.includes("--scale")) {
    const { scale } = await import("./draw-scale.mjs");
    await scale({ db, url, pwd, ok });
  } else if (process.argv.includes("--draw")) {
    const { auditDraw } = await import("./audit-draw.mjs");
    await auditDraw({
      db,
      url,
      pwd,
      ok,
      restart: async () => {
        await worker.stop();
        await start();
        return url;
      },
    });
  } else if (process.argv.includes("--admin")) {
    const { auditAdmin } = await import("./audit-admin.mjs");
    await auditAdmin({ db, pwd, url, secret, ok });
  } else if (process.argv.includes("--buyer")) {
    const { auditBuyer } = await import("./audit-buyer.mjs");
    await auditBuyer({
      url,
      db,
      secret,
      ok,
      dir,
      request,
      get,
      reserve,
      sessions,
    });
  } else if (process.argv.includes("--ui")) {
    const { browserAudit } = await import("./orders-browser.mjs");
    await browserAudit({ url, pwd, buyer, ok, dir, db, maintenance });
  } else if (process.argv.includes("--pix")) {
    const { auditPix } = await import("./audit-pix.mjs");
    await auditPix({
      url,
      secret,
      db,
      ok,
      request,
      reserve,
      get,
      sessions,
      maintenance,
      restart: async () => {
        await worker.stop();
        await start();
        return url;
      },
    });
  } else {
    const [one, two] = await sessions(2);
    const test = reserve("x", [1, 2], 2);
    for (const change of [
      { cpf: "11111111111" },
      { confirmation: "0" },
      { name: "" },
      { phone: "1199" },
      { rules: false },
      { privacy: false },
      { email: "a@" },
    ]) {
      const r = await request({ ...test, buyer: { ...buyer, ...change } }, one);
      assert.equal(r.http, 400, r.error);
    }
    ok("dados pessoais, dígitos, DDD, confirmação, e-mail e aceites");
    for (const change of [
      { total: 1 },
      { minutes: 300 },
      { auto: 31 },
      { manual: [1, 1] },
      { regulation: "outro" },
      { op: "paid" },
    ])
      assert.ok((await request({ ...test, ...change }, one)).http >= 400);
    assert.equal(count("x"), 0);
    ok("rejeita alterações de preço, prazo, quantidade e pagamento");
    const first = await request(test, one);
    assert.equal(first.http, 200, first.error);
    assert.equal(first.order.numbers.length, 4);
    assert.equal(first.order.amount, 2000);
    assert.equal(first.order.expires - first.order.created, 600000);
    assert.equal((await get("x", two, first.order.code)).order, null);
    assert.equal(
      (await request({ op: "cancel", slug: "x", code: first.order.code }, two))
        .http,
      409,
    );
    assert.ok(
      !JSON.stringify(first).includes(buyer.phone) &&
        !JSON.stringify(first).includes(buyer.cpf),
    );
    ok("reserva mista, prazo, dados mascarados e isolamento");
    assert.equal((await request(test, one)).order.code, first.order.code);
    assert.equal((await request({ ...test, manual: [8, 9] }, one)).http, 409);
    ok("reenvio, mesma chave com dados divergentes");
    const lost = await request(reserve("x", [2, 10]), two);
    assert.deepEqual(lost.unavailable, [2]);
    assert.equal(count("x"), 1);
    assert.equal(tickets("x"), 4);
    ok("conflito parcial sem novo pedido");
    db.exec(
      "CREATE TRIGGER force_rollback BEFORE INSERT ON numbered_tickets WHEN NEW.drawId='g' AND NEW.number=3 BEGIN SELECT RAISE(ABORT,'forced_failure'); END",
    );
    assert.equal((await request(reserve("g", [2, 3]), two)).http, 503);
    assert.equal(count("g"), 0);
    assert.equal(tickets("g"), 0);
    db.exec("DROP TRIGGER force_rollback");
    ok("rollback forçado após primeira atribuição");
    db.exec("ALTER TABLE order_throttle RENAME TO offline");
    try {
      assert.equal((await request(reserve("g", [4]), two)).http, 503);
      assert.equal(count("g"), 0);
    } finally {
      db.exec("ALTER TABLE offline RENAME TO order_throttle");
    }
    ok("tabela indisponível sem pedido parcial");
    const users = await sessions(100);
    const run = async (n, fn) => Promise.all(users.slice(0, n).map(fn));
    globalThis.qaPhase = "C";
    const a = await run(50, (s, i) => request(reserve("a", [33], 0, i), s));
    assert.equal(a.filter((r) => r.order).length, 1, summary(a));
    assert.equal(count("a"), 1);
    assert.equal(tickets("a"), 1);
    assert.equal(a.filter((r) => r.http === 409).length, 49);
    ok("A · 50 compradores disputam um número " + summary(a));
    globalThis.qaPhase = "B";
    const b = await run(100, (s, i) => request(reserve("b", [], 1, i), s));
    assert.equal(b.filter((r) => r.order).length, 100, summary(b));
    assert.equal(new Set(b.map((r) => r.order.numbers[0])).size, 100);
    assert.equal(tickets("b"), 100);
    ok("B · 100 automáticos simultâneos em 100.000 posições " + summary(b));
    globalThis.qaPhase = "";
    const same = reserve("c", [], 3);
    const replies = await run(20, () => request(same, users[0]));
    assert.equal(replies.filter((r) => r.order).length, 20, summary(replies));
    assert.equal(new Set(replies.map((r) => r.order.code)).size, 1);
    assert.equal(count("c"), 1);
    assert.equal(tickets("c"), 3);
    ok("C · 20 reenvios, um pedido " + summary(replies));
    const d = await run(15, (s, i) => request(reserve("d", [i]), s));
    assert.equal(tickets("d"), 5, summary(d));
    assert.equal(count("d"), 5);
    assert.equal(d.filter((r) => r.http === 409).length, 10, summary(d));
    ok("D · limite de cinco posições no mesmo CPF " + summary(d));
    const paid = d.find((r) => r.order).order;
    db.prepare(
      "UPDATE numbered_orders SET status='paid',paid=created WHERE id=(SELECT orderId FROM order_details WHERE code=?)",
    ).run(paid.code);
    db.exec(
      "UPDATE numbered_tickets SET state='sold',paid=reserved WHERE drawId='d' AND orderId IN (SELECT id FROM numbered_orders WHERE status='paid')",
    );
    assert.equal(
      (
        await request(
          { op: "cancel", slug: "d", code: paid.code },
          users[d.findIndex((r) => r.order)],
        )
      ).http,
      409,
    );
    assert.equal((await request(reserve("d", [77]), two)).http, 409);
    ok("pagos protegidos e computados no limite");
    const e = await request(reserve("e", [7]), one);
    await sleep(50);
    db.prepare(
      "UPDATE numbered_orders SET expires=created+1 WHERE drawId='e'",
    ).run();
    await Promise.all([
      maintenance(),
      request({ op: "cancel", slug: "e", code: e.order.code }, one),
    ]);
    assert.equal(tickets("e"), 0);
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM numbered_audit WHERE drawId='e' AND action IN ('expired','cancelled')",
        )
        .get().n,
      1,
    );
    ok("E · expiração e cancelamento concorrentes");
    const f = await run(10, (s, i) => request(reserve("f", [], 2, i), s));
    assert.equal(count("f"), 2, summary(f));
    assert.equal(tickets("f"), 4);
    assert.equal(f.filter((r) => r.http === 409).length, 8, summary(f));
    ok("F · disputa dos últimos quatro números " + summary(f));
    const cancel = await request(
      { op: "cancel", slug: "x", code: first.order.code },
      one,
    );
    assert.ok(cancel.cancelled);
    assert.equal(tickets("x"), 0);
    ok("cancelamento libera apenas o próprio pedido");
    const pending = await request(reserve("g", [18]), two);
    db.exec(
      "INSERT INTO pix_charges(orderId,externalId,expires) SELECT id,'isolated-test',expires FROM numbered_orders WHERE drawId='g';UPDATE numbered_orders SET expires=created+1 WHERE drawId='g'",
    );
    await sleep(50);
    await maintenance();
    assert.equal(
      (await get("g", two, pending.order.code)).order.status,
      "late",
    );
    assert.equal(tickets("g"), 1);
    ok("conciliação pendente retém os números");
    const publicInfo = await (await fetch(url + "/api/publico/c")).text();
    assert.ok(
      !publicInfo.includes(buyer.email) &&
        !publicInfo.includes(replies[0].order.code) &&
        !publicInfo.includes(buyer.phone),
    );
    assert.ok(
      !worker.log.includes(buyer.phone) && !worker.log.includes(buyer.cpf),
    );
    ok("API pública e logs sem identificação do comprador");
    await worker.stop();
    await start();
    globalThis.qaPhase = "J";
    const restored = await get("c", users[0]);
    assert.deepEqual(restored.order.numbers, replies[0].order.numbers);
    assert.equal(restored.order.expires, replies[0].order.expires);
    ok("persistência após reinício do Worker");
  }
} finally {
  await worker?.stop();
  db.close();
  writeFileSync(dir + "/report.json", JSON.stringify(results, null, 2));
  console.log(dir);
}
