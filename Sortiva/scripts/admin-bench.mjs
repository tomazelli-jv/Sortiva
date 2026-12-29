import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { administration } from "../app/administration.ts";
import { seedAdmin } from "./admin-demo.mjs";
import { unzipSync, strFromU8 } from "fflate";
let db = new DatabaseSync(":memory:");
db.exec(readFileSync("scripts/init-local.sql", "utf8"));
let queries = 0;
const adapter = {
  prepare(sql) {
    const st = db.prepare(sql);
    let args = [];
    return {
      bind(...values) {
        args = sql.includes("?1")
          ? [Object.fromEntries(values.map((v, i) => [String(i + 1), v]))]
          : values;
        return this;
      },
      first(k) {
        queries++;
        const r = st.get(...args);
        return k ? r?.[k] : r;
      },
      all() {
        queries++;
        return { results: st.all(...args) };
      },
      run() {
        queries++;
        return { meta: st.run(...args) };
      },
    };
  },
  batch(q) {
    return q.map((s) => s.all());
  },
};
async function get(b = {}) {
  queries = 0;
  const start = performance.now(),
    r = await administration(adapter, { op: "dashboard", period: 6, ...b }, {});
  assert.equal(r.status, 200);
  const data = b.format
    ? new Uint8Array(await r.arrayBuffer())
    : await r.json();
  console.log(
    JSON.stringify(b),
    Math.round(performance.now() - start),
    "ms",
    queries,
    "SQL",
  );
  return data;
}
seedAdmin(db, "synthetic", 1, 50);
const jan = Date.parse("2026-01-31T23:55:00-03:00"),
  feb = jan + 600000,
  mar = Date.parse("2026-03-04T12:00:00-03:00");
db.exec(
  `update numbered_orders set created=${jan},expires=${feb + 3600000},paid=iif(paid is null,null,${feb}) where drawId='demo7-0';update admin_refunds set at=${mar};update pix_control set refunded=refunded where refunded>0`,
);
const expected = db
  .prepare(
    "select sum(amount) gross,count(*) payments from numbered_orders where paid is not null",
  )
  .get();
const fees = db
  .prepare(
    "select sum(gross-net) fees from pix_control where state in ('received','refunded')",
  )
  .get().fees;
const refunds = db
  .prepare("select sum(refunded) refunds from pix_control")
  .get().refunds;
const month = (m) => ({
  period: 7,
  from: "2026-" + m + "-01",
  to: "2026-" + m + "-28",
});
const a = await get({ ...month("01"), to: "2026-01-31" }),
  b = await get(month("02")),
  c = await get(month("03"));
assert.equal(a.metrics.orders, 50);
assert.equal(a.metrics.gross, 0);
assert.equal(a.metrics.conversion, expected.payments * 2);
assert.equal(b.metrics.buyers, 1);
assert.equal(b.metrics.gross, expected.gross);
assert.equal(b.metrics.fees, fees);
assert.equal(b.metrics.net, expected.gross - fees);
assert.ok(b.metrics.missing);
assert.equal(c.metrics.net, -refunds);
assert.equal(c.metrics.refunds, refunds);
assert.equal((await get(month("04"))).metrics.average, null);
assert.deepEqual(
  [expected.gross, expected.payments, fees, refunds],
  [132500, 42, 1599, 5100],
);
for (const m of ["02", "03"]) {
  const finance = await get({ ...month(m), op: "table", report: 4, size: 50 });
  assert.equal(
    finance.rows.reduce((s, r) => s + r.Bruto, 0),
    m === "02" ? 132500 : 0,
  );
  assert.equal(
    finance.rows.reduce((s, r) => s + r.Devoluções, 0),
    m === "03" ? 5100 : 0,
  );
  assert.equal(finance.metrics.net, m === "02" ? 130901 : -5100);
}
const table = await get({ ...month("02"), op: "table", report: 0 });
assert.equal(table.rows[0].Bruto, expected.gross);
const xlsx = await get({
  ...month("02"),
  op: "table",
  report: 0,
  format: "xlsx",
});
assert.ok(
  strFromU8(unzipSync(xlsx)["xl/worksheets/sheet1.xml"]).includes(
    "<v>" + expected.gross / 100 + "</v>",
  ),
);
console.log(
  "PASS datas, coorte, taxas, identidade, devoluções, duplicata, período vazio, relatório e Excel",
  expected,
  fees,
  refunds,
);
for (const n of [10, 100]) {
  if (n === 10) {
    db.close();
    db = new DatabaseSync(":memory:");
    db.exec(readFileSync("scripts/init-local.sql", "utf8"));
  }
  seedAdmin(db, "synthetic", n, 100);
  console.log(n, "sorteios");
  await get();
  await get({ draw: "demo7-3", period: 3 });
  await get({ op: "table", report: 0 });
  await get({ op: "table", report: 1, format: "csv" });
}
db.close();
