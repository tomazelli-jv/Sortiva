import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { drawEngine } from "../app/draw-engine.ts";
import { seedDraw } from "./draw-demo.mjs";
import assert from "node:assert/strict";
let db = new DatabaseSync(":memory:");
db.exec(readFileSync("scripts/init-local.sql", "utf8"));
let freeze = 0,
  selection = 0;
const adapter = {
  prepare(sql) {
    const s = db.prepare(sql);
    let args = [];
    return {
      bind(...v) {
        args = sql.includes("?1")
          ? [Object.fromEntries(v.map((a, i) => [String(i + 1), a]))]
          : v;
        return this;
      },
      first(k) {
        const x = s.get(...args);
        return k ? x?.[k] : x;
      },
      all() {
        return { results: s.all(...args) };
      },
      run() {
        const t = performance.now(),
          meta = s.run(...args);
        if (sql.startsWith("insert into draw_runs"))
          freeze = performance.now() - t;
        if (sql.startsWith("insert into draw_results"))
          selection = performance.now() - t;
        return { meta };
      },
    };
  },
};
const prepare = async (id) =>
  (await drawEngine(adapter, { id, op: "prepare" })).json();
const multi = seedDraw(db, 6, {
  groups: [2, 4],
  singleBuyer: true,
  same: true,
});
const multiResult = await prepare(multi.id);
assert.equal(multiResult.stats.people, 1);
assert.equal(multiResult.stats.total, 6);
assert.equal(multiResult.ready, true);
console.log("PASS dois pedidos da mesma identidade, seis participações");
const partial = seedDraw(db, 4, { capacity: 6, requireFull: true });
assert.equal((await prepare(partial.id)).ready, false);
assert.equal(
  (await drawEngine(adapter, { id: partial.id, op: "start" })).status,
  409,
);
console.log("PASS venda integral obrigatória");
const cases = seedDraw(db, 4, { capacity: 12, groups: [1, 3] });
const run = (sql, ...v) => db.prepare(sql).run(...v);
for (const status of ["expired", "cancelled"])
  run(
    "insert into numbered_orders values(?,?,?,?,?,?,?,null)",
    crypto.randomUUID(),
    cases.id,
    "anonymous",
    500,
    status,
    1,
    2,
  );
run(
  "update pix_control set state='refunded',refunded=gross where orderId=?",
  cases.buyers[0].oid,
);
const filtered = await prepare(cases.id);
assert.equal(filtered.stats.total, 3);
assert.equal(filtered.ready, true);
console.log("PASS expirados, cancelados, devolução integral e números livres");
const late = seedDraw(db, 2);
run(
  "update pix_control set state='review',reason='Pagamento tardio' where orderId=?",
  late.buyers[0].oid,
);
assert.equal((await prepare(late.id)).ready, false);
console.log("PASS pagamento tardio impede congelamento");
const orphan = seedDraw(db, 1, { capacity: 2, open: true });
assert.throws(() =>
  run(
    "insert into numbered_tickets values(?,1,'sold','x','absent',1,3,2)",
    orphan.id,
  ),
);
console.log("PASS vínculo ausente rejeitado pelo banco");
const valid = await drawEngine(adapter, { id: cases.id, op: "start" });
assert.equal(valid.status, 200);
const ref = (await valid.json()).ref;
const before = db
  .prepare("select * from draw_entries where run=? order by idx")
  .all(ref);
assert.deepEqual(
  before.map((x) => x.number),
  [1, 2, 3],
);
run(
  "update pix_control set state='refunded',refunded=gross where orderId=?",
  cases.buyers[1].oid,
);
assert.deepEqual(
  db.prepare("select * from draw_entries where run=? order by idx").all(ref),
  before,
);
assert.equal(
  db
    .prepare(
      "select count(*) n from draw_events where action='financial_after_freeze' and drawId=?",
    )
    .get(cases.id).n,
  1,
);
console.log("PASS devolução posterior não reescreve conjunto congelado");
db.close();
db = new DatabaseSync(":memory:");
db.exec(readFileSync("scripts/init-local.sql", "utf8"));
for (const n of [1, 2, 5, 10, 20, 50, 100, 500, 1000, 10000, 100000]) {
  const { id, buyers } = seedDraw(db, n, {
    groups: n === 20 ? [10, 5, 3, 2] : undefined,
    same: n === 20,
  });
  const times = [];
  async function call(op) {
    const t = performance.now(),
      r = await drawEngine(adapter, { id, op }),
      d = await r.json();
    assert.equal(r.status, 200, JSON.stringify(d).slice(0, 240));
    times.push(Math.round(performance.now() - t));
    return d;
  }
  const prep = await call("prepare");
  assert.equal(prep.ready, true, JSON.stringify(prep.stats));
  assert.equal(prep.stats.total, n);
  const people = await call("people");
  if (n === 20)
    assert.deepEqual(
      people.rows.map((r) => r.qty),
      [10, 5, 3, 2],
    );
  const start = await call("start");
  assert.ok(!start.target);
  const row = db.prepare("select * from draw_official where drawId=?").get(id);
  assert.equal(row.number, row.idx);
  assert.ok(
    buyers.some(
      (v) =>
        v.oid === row.orderId &&
        v.buyer === row.buyer &&
        v.numbers.includes(row.number),
    ),
  );
  assert.equal(
    db
      .prepare("select count(*) n from draw_entries where run=? and idx=number")
      .get(start.ref).n,
    n,
  );
  assert.throws(() =>
    db.prepare("delete from draw_entries where run=?").run(start.ref),
  );
  assert.equal((await call("start")).ref, start.ref);
  console.log(
    "PASS",
    n,
    times,
    "freezeSQL",
    freeze.toFixed(1),
    "resultSQL",
    selection.toFixed(1),
    "RSS MiB",
    Math.round(process.memoryUsage().rss / 1048576),
    "slots",
    prep.slots.length,
  );
  if(n===20) await (await import("./restore9.mjs")).verify(db);
  if (n !== 100000) {
    db.close();
    db = new DatabaseSync(":memory:");
    db.exec(readFileSync("scripts/init-local.sql", "utf8"));
  }
}
