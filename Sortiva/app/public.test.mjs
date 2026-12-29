import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { empty } from "./numbered.ts";
import { consult, picture, permitted } from "./public-data.ts";
import { notice, sampleAvailable } from "./public-model.ts";
const q = {
  manual: [],
  auto: 0,
  size: 50,
  page: 0,
  filter: "all",
  review: false,
};
function fixture(t, config = {}, status = "published", ends = null) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync("scripts/init-local.sql", "utf8"));
  const c = {
    ...empty,
    price: 500,
    title: "X".repeat(80),
    description: "A".repeat(2000),
    opens: "2020-01-01T01:00",
    closes: "2099-01-01T01:00",
    privateField: "private-value",
    ...config,
  };
  db.prepare(
    "INSERT INTO numbered_draws VALUES('private-id',?,?,1,1,'secret-action',?,9,'private-buyer','secret-nonce','private-hash')",
  ).run(JSON.stringify(c), status, ends);
  const slug = db.prepare("SELECT slug FROM numbered_links").get().slug;
  const binding = {
    prepare(sql) {
      const stmt = db.prepare(sql.replace(/\?(\d+)/g, ":p$1"));
      return {
        bind(...args) {
          const vals = sql.includes("?1")
            ? [{ p1: args[0], p2: args[1] }]
            : args;
          return {
            first: (key) => {
              const row = stmt.get(...vals);
              return key ? (row?.[key] ?? null) : row;
            },
            all: () => ({ results: stmt.all(...vals) }),
          };
        },
      };
    },
  };
  const call = (opts) => consult(binding, slug, opts);
  function occupy(n, state, expiry = Date.now() + 60000) {
    if (state === "blocked")
      return db
        .prepare(
          "INSERT INTO numbered_tickets(drawId,number,state) VALUES('private-id',?,'blocked')",
        )
        .run(n);
    const id = "private-order-" + n,
      paid = state === "sold" ? expiry - 1 : null;
    db.prepare(
      "INSERT INTO numbered_orders VALUES(?,'private-id','private-buyer',500,'pending',?,?,?)",
    ).run(id, expiry - 10000, expiry, paid);
    db.prepare(
      "INSERT INTO numbered_tickets VALUES('private-id',?,?,'private-buyer',?,?,?,?)",
    ).run(n, state, id, expiry - 10000, expiry, paid);
  }
  return { call, db, binding, slug, occupy };
}
test("produção e rascunhos", async (t) => {
  assert.equal(permitted({}), false);
  const { call, binding, slug } = fixture(
    t,
    { cover: "private-value" },
    "draft",
  );
  assert.equal(await call(), null);
  assert.equal(await picture(binding, slug, 0), null);
});
for (const [raw, state, config, ends] of [
  ["published", "scheduled", { opens: "2098-01-01T12:00" }],
  ["published", "closed", { closes: "2021-01-01T12:00" }],
  ["paused", "paused"],
  ["closed", "closed"],
  ["drawing", "drawing", {}, Date.now() + 60000],
  ["drawing", "finished", {}, 1],
  ["cancelled", "cancelled"],
]) {
  test("consulta e revisão · " + state + raw, async (t) => {
    const { call } = fixture(t, config, raw, ends);
    const res = await call({ ...q, review: true, auto: 1 });
    assert.equal(res.info.state, state);
    assert.ok(res.error && !res.total);
    assert.equal(
      res.info.winner,
      undefined,
      "Encerramento sem publicação não revela o resultado",
    );
    assert.doesNotMatch(JSON.stringify(res), /private-|secret-/);
  });
}
for (const count of [100, 1000, 10000, 100000]) {
  test("última página e privacidade " + count, async (t) => {
    const { call } = fixture(t, { count });
    const response = await call({ ...q, page: count / 50 - 1 });
    assert.equal(response.cells.length, 50);
    assert.equal(response.cells.at(-1).n, count - 1);
    assert.doesNotMatch(JSON.stringify(response), /private-|secret-/);
    assert.ok(JSON.stringify(response).length < 6000);
  });
}
test("revalidação de dois conflitos e expiração", async (t) => {
  const { call, occupy } = fixture(t);
  const selection = { ...q, manual: [0, 2, 3, 8], review: true };
  assert.equal((await call(selection)).total, 2000);
  occupy(0, "reserved");
  occupy(2, "sold");
  occupy(5, "blocked");
  occupy(8, "reserved", Date.now() - 2000);
  const data = await call(selection);
  assert.deepEqual(data.unavailable, [0, 2]);
  assert.ok(data.error);
  assert.equal(data.info.sold, 1);
  assert.equal(data.info.available, 997);
  assert.equal((await call({ ...selection, manual: [3, 8] })).total, 1000);
  assert.ok(
    (await call({ ...q, filter: "free" })).cells.every(
      (c) => c.state === "available",
    ),
  );
});
test("mínimo, máximo, modalidade, página e pesquisa", async (t) => {
  const { call } = fixture(t, { min: 2, max: 5, selection: "manual" });
  for (const bad of [
    { auto: 2 },
    { manual: [0] },
    { manual: [1, 1] },
    { manual: [0, 1, 2, 3, 4, 5] },
    { search: 1234 },
    { page: -1 },
    { page: 20 },
    { filter: "secret" },
    { size: 999 },
    { auto: 1.2 },
    { manual: [0, "1"] },
  ])
    assert.ok((await call({ ...q, review: true, ...bad })).error);
  const random = fixture(t, { selection: "random" });
  assert.ok((await random.call({ ...q, manual: [2] })).error);
  assert.equal(
    (await random.call({ ...q, auto: 5, review: true })).total,
    2500,
  );
});
test("esgotado e reserva temporária", async (t) => {
  for (const state of ["sold", "reserved"]) {
    const { call, occupy } = fixture(t, { count: 2, max: 2 });
    occupy(0, state);
    occupy(1, state);
    assert.match(
      notice((await call()).info),
      state === "sold" ? /Esgotado/ : /temporariamente/,
    );
  }
});
test("amostragem sem repetição e sem posições ocupadas", async (t) => {
  const { call, occupy } = fixture(t, { first: 1, count: 10 });
  occupy(2, "sold");
  occupy(4, "blocked");
  occupy(5, "reserved");
  const data = await call({ ...q, manual: [1, 3], auto: 5, review: true });
  assert.deepEqual(data.sample, [6, 7, 8, 9, 10]);
  assert.equal(data.total, 3500);
  for (let i = 0; i < 100; i++) {
    const sample = sampleAvailable(50, 100000, [50, 52, 54], 100);
    assert.equal(new Set(sample).size, 100);
    assert.ok(
      sample.every((n) => n >= 50 && n < 100050 && ![50, 52, 54].includes(n)),
    );
  }
});
