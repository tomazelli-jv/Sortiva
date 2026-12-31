import { seedDraw } from "./draw-demo.mjs";
import { mac, protect } from "../app/orders.ts";
import { unseal } from "../app/buyer-auth.ts";
import { readCode } from "./buyer-demo.mjs";
import { chromium } from "../outputs/qa/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
export async function run({ url, db, ok, secret, buyer }) {
  let cookie = "";
  async function call(op, extra = {}, status = 200) {
    const t = performance.now();
    const r = await fetch(url + "/api/pedidos/area", {
      method: "POST",
      headers: {
        "x-sortiva": "buyer",
        "content-type": "application/json",
        cookie,
      },
      body: JSON.stringify({ op, ...extra }),
    });
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(r.status, status, op + " " + r.status);
    if (r.headers.get("set-cookie"))
      cookie = [cookie, ...r.headers.getSetCookie().map((x) => x.split(";")[0])]
        .filter(Boolean)
        .join("; ");
    if (op === "pdf") {
      assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      return;
    }
    return {
      ...JSON.parse(bytes),
      ms: Math.round(performance.now() - t),
      bytes: bytes.length,
    };
  }
  await call("list");
  const device = cookie;
  const challenge = await call("request", {
    cpf: buyer.cpf,
    phone: buyer.phone,
  });
  await call("confirm", {
    request: challenge.request,
    otp: readCode(db, secret, challenge.request),
  });
  const participant = await mac(secret, "cpf:" + buyer.cpf),
    recipient = await mac(secret, "phone:" + buyer.phone);
  const encrypted = await protect(
    secret,
    JSON.stringify({ phone: buyer.phone, email: buyer.email }),
  );
  const foreign = seedDraw(db, 2);
  let prev = 0;
  for (const n of [10, 100, 1000, 5000, 10000, 50000]) {
    const diff = Math.min(1000, n - prev);
    let seed;
    for (let j = prev; j < n; j += diff) {
      seed = seedDraw(db, diff + 499, {
        groups: [500, ...Array(diff - 1).fill(1)],
        capacity: 100000,
        fixtureOwner: participant,
      });
      db.exec("begin");
      db.prepare(
        "update order_details set contact=? where orderId in(select id from numbered_orders where drawId=?)",
      ).run(encrypted, seed.id);
      db.prepare(
        "update buyer_history set recipient=? where orderId in(select id from numbered_orders where drawId=?)",
      ).run(recipient, seed.id);
      db.exec("commit");
      // Each fixture has its own protected identifier. Use the same identity at creation for the benchmark.
      assert.equal(seed.buyers[0].buyer, participant);
    }
    const plan = db
      .prepare(
        "explain query plan select code from buyer_history where participant=? and recipient=? and (created,code)<(?,?) order by created desc,code desc limit 6",
      )
      .all(participant, recipient, Date.now(), "Z");
    assert.ok(plan.some((x) => x.detail.includes("history_verified")));
    const before = process.memoryUsage().heapUsed,
      t = performance.now();
    const all = db
      .prepare(
        "select x.contact,x.code,x.name,o.created,x.quantity,o.status,json_extract(d.config,'$.title') title from numbered_orders o join order_details x on x.orderId=o.id join numbered_draws d on d.id=o.drawId where o.participant=? order by o.created desc,x.code",
      )
      .all(participant);
    let valid = 0;
    for (const row of all)
      if (
        (await mac(
          secret,
          "phone:" + JSON.parse(await unseal(secret, row.contact)).phone,
        )) === recipient
      )
        valid++;
    assert.equal(valid, n);
    const oldMs = Math.round(performance.now() - t),
      delta = process.memoryUsage().heapUsed - before;
    all.length = 0;
    const first = await call("list");
    assert.equal(first.count, n);
    assert.equal(first.stats.total, n);
    assert.equal(first.stats.paid, n);
    assert.equal(first.items.length, 6);
    assert.ok(!first.items.some((x) => x.numbers || x.contact || x.name));
    const edge = (item, back = false) => ({
      created: item.created,
      code: item.code,
      back,
    });
    const next = await call("list", {
      page: 1,
      cursor: edge(first.items.at(-1)),
    });
    assert.equal(
      new Set([...first.items, ...next.items].map((x) => x.code)).size,
      Math.min(12, n),
    );
    const back = await call("list", { cursor: edge(next.items[0], true) });
    assert.deepEqual(back.items, first.items);
    const code = seed.buyers[0].code;
    const found = await call("list", { q: code, filter: "paid" });
    assert.equal(found.count, 1);
    assert.equal((await call("list", { filter: "done" })).count, 0);
    assert.equal(
      (await call("list", { sort: "old" })).items[0].created <=
        first.items[0].created,
      true,
    );
    const group = await call("group", { code });
    assert.equal(group.stats.quant, diff + 499);
    assert.equal(group.numbers.length, 120);
    assert.equal(
      (await call("group", { code, numberOffset: 120 })).numbers[0],
      120,
    );
    assert.deepEqual(
      (await call("group", { code, numberSearch: "00007" })).numbers,
      [7],
    );
    assert.equal((await call("detail", { code })).order.numbers.length, 500);
    await call("pdf", { code });
    await call("detail", { code: foreign.buyers[0].code }, 404);
    const anchor = db
      .prepare(
        "select created,code from buyer_history where participant=? and recipient=? order by created desc,code desc limit 1 offset ?",
      )
      .get(participant, recipient, Math.max(0, n - 7));
    const deep = await call("list", {
      page: Math.floor((n - 1) / 6),
      cursor: anchor,
    });
    assert.equal(deep.items.length, 6);
    console.log(
      JSON.stringify({
        n,
        oldMs,
        oldRows: valid,
        heapDelta: delta,
        rss: process.memoryUsage().rss,
        first: first.ms,
        deep: deep.ms,
        next: next.ms,
        bytes: first.bytes,
        plan: plan.map((x) => x.detail),
      }),
    );
    ok(
      n +
        " compras, cursores, filtros, isolamento, grupo, números e comprovante",
    );
    prev = n;
  }
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    await p.context().addCookies(
      cookie.split("; ").map((pair) => {
        const [name, value] = pair.split("=");
        return { name, value, url };
      }),
    );
    await p.goto(url + "/meus-numeros");
    await p.waitForSelector(".card6");
    await p.click('[aria-label="Próxima"]');
    await p.waitForFunction(() =>
      document.querySelector(".pager6")?.textContent.includes("2 /"),
    );
    assert.equal(await p.locator(".card6").count(), 6);
    ok("50 mil no navegador e próxima página");
  } finally {
    await browser.close();
  }
  cookie = device;
  assert.ok((await call("list")).login);
}
