import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { drawEngine } from "../app/draw-engine.ts";
import { seedDraw } from "./draw-demo.mjs";
import assert from "node:assert/strict";
let db = new DatabaseSync(":memory:");
db.exec(readFileSync("scripts/init-local.sql", "utf8"));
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
        return { meta: s.run(...args) };
      },
    };
  },
};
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
    "RSS MiB",
    Math.round(process.memoryUsage().rss / 1048576),
    "slots",
    prep.slots.length,
  );
  if (n !== 100000) {
    db.close();
    db = new DatabaseSync(":memory:");
    db.exec(readFileSync("scripts/init-local.sql", "utf8"));
  }
}
