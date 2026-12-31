import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync } from "node:fs";
import { seedDraw, sha } from "./draw-demo.mjs";
export async function run({ url, db, pwd, secret, ok, reserve, dir }) {
  const round = process.argv.at(-1);
  let phase = "setup",
    records = [];
  const summary = {};
  const many = async (n, fn) => {
    const all = await Promise.allSettled(
      Array.from({ length: n }, (_, i) => fn(i)),
    );
    const failed = all.filter((r) => r.status === "rejected");
    if (failed.length) {
      console.log("rejected", failed.length, failed[0].reason.message);
      throw failed[0].reason;
    }
    return all.map((x) => x.value);
  };
  const row = (sql, ...args) => db.prepare(sql).get(...args);
  async function hit(path, body, headers = {}) {
    const start = performance.now();
    const r = await fetch(
      url + path,
      body
        ? {
            method: "POST",
            headers: { "content-type": "application/json", ...headers },
            body: JSON.stringify(body),
          }
        : {},
    );
    const text = await r.text();
    records.push({
      status: r.status,
      ms: Math.round(performance.now() - start),
    });
    assert.ok(
      r.ok || (phase === "C" && r.status === 409),
      phase + " " + r.status,
    );
    if (path.startsWith("/api")) assert.ok(r.headers.get("x-request-id"));
    return {
      status: r.status,
      data: r.headers.get("content-type")?.includes("json")
        ? JSON.parse(text)
        : {},
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  async function test(k, fn) {
    records = [];
    phase = k;
    globalThis.qaPhase = "91-" + round + "-" + k;
    const t = Date.now(),
      cpu = process.cpuUsage();
    try {
      await fn();
      assert.equal(row("pragma quick_check").quick_check, "ok");
      assert.equal(db.prepare("pragma foreign_key_check").all().length, 0);
      assert.equal(
        row(
          "select count(*) n from numbered_tickets t left join numbered_orders o on o.id=t.orderId where t.state in ('sold','reserved') and o.id is null",
        ).n,
        0,
      );
      ok("91 " + round + " " + k);
    } finally {
      const ms = records.map((x) => x.ms).sort((a, b) => a - b),
        n = ms.length;
      const stats = {
        k,
        n,
        success: records.filter((x) => x.status >= 200 && x.status < 300)
          .length,
        conflicts: records.filter((x) => x.status === 409 && k === "C").length,
        unavailable: records.filter((x) => x.status === 503).length,
        retries: 0,
        mean: Math.round(ms.reduce((a, b) => a + b, 0) / n),
        p95: ms[Math.ceil(n * 0.95) - 1],
        p99: ms[Math.ceil(n * 0.99) - 1],
        elapsed: Date.now() - t,
        cpu: process.cpuUsage(cpu),
        rss: process.memoryUsage().rss,
      };
      summary[k] = {
        ...stats,
        unexpected: n - stats.success - stats.conflicts,
      };
      writeFileSync(dir + "/load91.json", JSON.stringify(summary, null, 2));
      console.log("METRIC", JSON.stringify(summary[k]));
      globalThis.qaPhase = undefined;
    }
  }
  const checkout = (b, cookie = "") =>
    hit("/api/pedidos", b, { "x-sortiva": "checkout", cookie });
  const session = async () =>
    (await checkout({ op: "recover", slug: "a" })).cookie;
  const publicRead = () => hit("/api/publico/a");
  const maintenance = () =>
    hit(
      "/api/pedidos",
      { op: "maintenance" },
      {
        "x-sortiva": "checkout",
        "x-maintenance": sha("maintenance:" + secret),
      },
    );
  const area = (cookie, code) =>
    hit("/api/pedidos/area", code ? { op: "detail", code } : { op: "list" }, {
      "x-sortiva": "buyer",
      cookie,
    });
  const adminCookie = (
    await hit("/api", { action: "login" }, { "x-admin-key": "Bearer " + pwd })
  ).cookie;
  const admin = (b) =>
    hit("/api", b, { "x-admin-key": "Bearer session", cookie: adminCookie });
  const dashboard = () =>
    admin({ action: "admin", op: "dashboard", period: 6 });
  const mark = (code) => {
    const { id, externalId } = row(
      "select x.orderId id,c.externalId from order_details x join pix_charges c on c.orderId=x.orderId where code=?",
      code,
    );
    db.prepare("update pix_mock set status='RECEIVED',paid=? where ref=?").run(
      Date.now(),
      id,
    );
    db.prepare("update pix_control set due=0 where orderId=?").run(id);
    return externalId;
  };
  if (process.argv.includes("--long")) {
    await test("I", async () => {
      const start = Date.now();
      let i = 0;
      do {
        const cookie = await session();
        await hit("/sorteio/a");
        const order = (await checkout(reserve("a", [i], 0, i + 1000), cookie))
          .data.order;
        assert.ok(order.code);
        const [detail] = await Promise.all([
          area(cookie, order.code),
          dashboard(),
          publicRead(),
        ]);
        assert.equal(detail.data.order.code, order.code);
        if (i % 2 === 0) mark(order.code);
        else
          db.prepare(
            "update numbered_orders set expires=created+1 where id=(select orderId from order_details where code=?)",
          ).run(order.code);
        await maintenance();
        const status = row(
          "select o.status from numbered_orders o join order_details x on x.orderId=o.id where x.code=?",
          order.code,
        ).status;
        assert.equal(status, i % 2 === 0 ? "paid" : "expired");
        i++;
        await sleep(9000);
      } while (Date.now() - start < 900000);
      await publicRead();
      assert.ok(i >= 30);
    });
    return;
  }
  await test("A", async () => {
    const reads = many(100, publicRead);
    writeFileSync(dir + "/probe.json", JSON.stringify({ round }));
    await reads;
  });
  const users = await many(100, session);
  let orders;
  await test("B", async () => {
    orders = await many(100, (i) =>
      checkout(reserve("a", [i], 0, i + 1), users[i]),
    );
    assert.equal(new Set(orders.map((x) => x.data.order.numbers[0])).size, 100);
    assert.equal(
      row("select count(*) n from numbered_orders where drawId='a'").n,
      100,
    );
  });
  await test("C", async () => {
    const results = await many(50, (i) =>
      checkout(reserve("b", [125], 0, i + 1), users[i]),
    );
    assert.equal(results.filter((x) => x.status === 409).length, 49);
    assert.equal(
      row("select count(*) n from numbered_tickets where drawId='b'").n,
      1,
    );
  });
  const code = orders[0].data.order.code;
  const charge = mark(code),
    event = crypto.randomUUID();
  await test("D", async () => {
    await many(100, () =>
      hit(
        "/api/asaas",
        {
          event: "PAYMENT_RECEIVED",
          id: event,
          payment: { id: charge, status: "RECEIVED", value: 5 },
        },
        { "asaas-access-token": sha("local-pix:" + secret) },
      ),
    );
    assert.equal(
      row("select count(*) n from numbered_audit where action='paid'").n,
      1,
    );
  });
  await test("E", () =>
    many(50, async (i) => {
      const c = orders[i].data.order.code;
      const r = await area(users[i], i % 2 ? c : null);
      if (i % 2) assert.equal(r.data.order.code, c);
      else assert.ok(r.data.items.some((x) => x.code === c));
    }));
  await test("F", async () => {
    mark(orders[1].data.order.code);
    await Promise.all([
      maintenance(),
      many(4, dashboard),
      many(5, (i) => checkout(reserve("c", [i], 0, i + 1), users[i])),
    ]);
    assert.equal(
      row("select count(*) n from numbered_orders where status='paid'").n,
      2,
    );
  });
  const draw = seedDraw(db, 100000);
  await test("G", async () => {
    await Promise.all([
      admin({ action: "draw", op: "start", id: draw.id }),
      sleep(100).then(() => many(6, publicRead)),
      sleep(100).then(dashboard),
    ]);
    assert.equal(
      row("select total from draw_official where drawId=?", draw.id).total,
      100000,
    );
  });
  await test("H", async () => {
    const target = orders[3].data.order.code;
    db.prepare(
      "update numbered_orders set expires=created+1 where id=(select orderId from order_details where code=?)",
    ).run(target);
    mark(orders[2].data.order.code);
    await Promise.all([
      maintenance(),
      publicRead(),
      dashboard(),
      area(users[0]),
    ]);
    assert.equal(
      row(
        "select status from numbered_orders join order_details on orderId=id where code=?",
        target,
      ).status,
      "expired",
    );
    assert.equal(
      row(
        "select count(*) n from numbered_orders where drawId='a' and status='paid'",
      ).n,
      3,
    );
  });
}
