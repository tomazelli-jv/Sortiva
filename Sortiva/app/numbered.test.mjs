import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  empty,
  formatNumber,
  sequence,
  validate,
  status,
  timestamp,
  parseConfig,
} from "./numbered.ts";
import { numbered } from "./api/numbered.ts";
const c = {
  ...empty,
  title: "Teste",
  description: "Descrição",
  prize: "Prêmio",
  opens: "2020-01-01T12:00",
  closes: "2099-01-01T12:00",
  scheduled: "2099-01-02T12:00",
  price: 500,
  rules: "Teste",
};
for (const [count, first, from, to] of [
  [100, 0, "00", "99"],
  [1000, 0, "000", "999"],
  [10000, 0, "0000", "9999"],
  [100000, 0, "00000", "99999"],
  [1000, 1, "0001", "1000"],
]) {
  test("sequência " + from + " até " + to, () => {
    const config = { ...c, count, first },
      set = new Set();
    for (let i = 0; i < Math.ceil(count / 50); i++) {
      const values = sequence(config, i);
      assert.ok(values.length <= 50);
      values.forEach((n) => set.add(n));
    }
    assert.equal(set.size, count);
    assert.equal(formatNumber(config, first), from);
    assert.ok(set.has(to));
  });
}
test("limites e dinheiro em centavos", () => {
  assert.equal(validate(c), "");
  for (const changes of [
    { count: 0 },
    { count: 1000001 },
    { first: -1 },
    { min: 11 },
    { limit: 2 },
    { max: 0 },
    { price: 1.5 },
    { price: 0 },
    { price: Infinity },
    { minutes: -1 },
    { selection: "X" },
    { closes: "2028-02-31T12:00" },
    { opens: c.closes },
    { scheduled: c.opens },
  ])
    assert.ok(validate({ ...c, ...changes }));
  assert.equal(parseConfig({ ...c, price: "3.14" }), null);
  assert.ok(!("potential" in parseConfig({ ...c, potential: 1 })));
});
test("relógio de abertura, pausa, encerramento e resultado", () => {
  const start = timestamp(c.opens),
    end = timestamp(c.closes);
  assert.equal(status("published", c, 0, start - 1), "scheduled");
  assert.equal(status("published", c, 0, start), "open");
  assert.equal(status("paused", c, 0, start), "paused");
  assert.equal(status("paused", c, 0, end), "closed");
  assert.equal(status("drawing", c, end, end - 1), "drawing");
  assert.equal(status("drawing", c, end, end), "finished");
});
function binding(db) {
  return {
    prepare(sql) {
      const stmt = db.prepare(sql.replaceAll(/\?[12]/g, "?"));
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args),
            run: () => ({ meta: stmt.run(...args) }),
            all: () => ({ results: stmt.all(...args) }),
          };
        },
      };
    },
  };
}
test("migração, venda única, expiração, auditoria e reabertura do arquivo SQLite", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "sortiva-numbered-")),
    path = join(folder, "test.sqlite");
  let db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  });
  db.exec(readFileSync("drizzle/0000_reflective_hobgoblin.sql", "utf8"));
  db.exec("INSERT INTO draws VALUES ('antigo','A','B','[]',2,1,2,'Ana')");
  for (const f of [
    "0001_petite_landau",
    "0002_graceful_namora",
    "0003_chemical_hannibal_king",
    "0004_safe_layla_miller",
    "0005_pix",
    "0006_buyer",
    "0007_admin",
    "0008_draws",
  ])
    db.exec(readFileSync("drizzle/" + f + ".sql", "utf8"));
  const call = (op, data = {}) => numbered(binding(db), { op, ...data });
  const { id } = await (await call("publish", { config: c })).json();
  const now = Date.now();
  for (const who of ["A", "B"])
    db.prepare(
      "INSERT INTO numbered_orders VALUES(?,?,?,500,'paid',?,?,?)",
    ).run(who, id, who, now - 5000, now + 60000, now);
  const ticket = db.prepare(
    "INSERT INTO numbered_tickets VALUES(?,?,?,?,?,?,?,?)",
  );
  ticket.run(id, 1, "sold", "A", "A", now - 5000, now + 60000, now);
  assert.throws(() =>
    ticket.run(id, 1, "sold", "B", "B", now - 5000, now + 60000, now),
  );
  assert.throws(() =>
    db.exec("UPDATE numbered_tickets SET participant='B',orderId='B'"),
  );
  assert.throws(() =>
    ticket.run(id, 1000, "blocked", null, null, null, null, null),
  );
  ticket.run(id, 2, "reserved", "B", "B", now - 5000, now - 10, null);
  ticket.run(id, 3, "blocked", null, null, null, null, null);
  assert.equal(
    (await call("publish", { id, config: { ...c, price: 10 }, version: 1 }))
      .status,
    409,
  );
  assert.throws(() => db.exec("UPDATE numbered_draws SET config='{}'"));
  assert.equal((await call("close", { id, version: 1 })).status, 200);
  assert.equal(
    (await call("start", { id, version: 2 })).status,
    409,
    "O fluxo legado não pode contornar a conferência financeira",
  );
  assert.equal((await call("start", { id, version: 2 })).status, 409);
  db.close();
  db = new DatabaseSync(path);
  const result = (await (await call("view", { id })).json()).item;
  assert.equal(result.state, "closed");
  assert.equal(result.confirmed, 500);
  assert.equal(result.available, 998);
  assert.equal(result.blocked, 1);
  assert.equal(result.reserved, 0);
  assert.equal(
    db.prepare("SELECT winner FROM numbered_draws").get().winner,
    null,
  );
  assert.equal(db.prepare("SELECT winner FROM draws").get().winner, "Ana");
  assert.equal(db.prepare("SELECT count(*) n FROM numbered_audit").get().n, 2);
});
