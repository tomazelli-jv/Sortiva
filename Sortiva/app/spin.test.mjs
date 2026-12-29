import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  pointed,
  turns,
  validEntries,
  cruise,
  brake,
  cutoff,
  revealLead,
  duration,
  digest,
  seal,
} from "./spin.ts";

test("limites e identificadores", () => {
  for (const entries of [[], ["Ana"], ["Ana", "ana"], ["Ana", "x".repeat(61)]])
    assert.equal(validEntries(entries), false);
  assert.ok(validEntries(["Ana #01", "Ana #02", "x".repeat(60)]));
});

for (const n of [2, 5, 10, 20, 50, 100, 1000]) {
  test(n + " participantes", () => {
    for (let target = 0; target < n; target++) {
      let last = 0;
      for (let f = 0; f <= 900; f++) {
        const a = turns(f / 900, n, target);
        assert.ok(a >= last);
        const closest = Math.round((Math.ceil(a) - a) * n) % n;
        if (Math.abs(((a * n) % 1) - 0.5) > 1e-9)
          assert.equal(pointed(a, n), closest);
        last = a;
      }
      assert.equal(pointed(last, n), target);
      assert.ok(Math.abs(last * n - Math.round(last * n)) < 1e-8);
    }
  });
}

test("migração preserva registros e impede alteração ou exclusão após início", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("drizzle/0000_reflective_hobgoblin.sql", "utf8"));
  db.exec(
    "INSERT INTO draws(id,title,prize,names,total,created) VALUES('a','a','a','[]',2,1)",
  );
  db.exec(readFileSync("drizzle/0001_petite_landau.sql", "utf8"));
  db.exec("UPDATE draws SET ends=15000,winner='A'");
  assert.throws(() => db.exec("UPDATE draws SET names='[]'"), /sealed draw/);
  assert.throws(() => db.exec("UPDATE draws SET winner='B'"), /sealed draw/);
  assert.throws(() => db.exec("DELETE FROM draws"), /sealed draw/);
  db.close();
});
test("compromisso vincula sorteio, prazo, ordem, vencedor e segredo", async () => {
  const args = ["id", 15000, await digest('["A","B"]'), "A", "nonce"];
  const expected = await seal(...args);
  for (let i = 0; i < args.length; i++) {
    const copy = [...args];
    copy[i] += "!";
    assert.notEqual(await seal(...copy), expected);
  }
});
test("trajetória comum até a revelação, frenagem contínua mesmo com atraso", () => {
  for (let i = 0; i < 100; i++) {
    for (let ms = 0; ms <= cutoff; ms += 50)
      assert.equal(turns(ms / duration, 100, i), turns(ms / duration, 100, 0));
    for (const delay of [0, 400, 18000]) {
      const origin = cruise(cutoff + delay);
      const initial =
        (brake(origin, 0.00001, 100, i) - origin) / (0.00001 * revealLead);
      assert.ok(Math.abs(initial - 0.00125) < 1e-6);
      assert.equal(pointed(brake(origin, 1, 100, i), 100), i);
    }
  }
});
