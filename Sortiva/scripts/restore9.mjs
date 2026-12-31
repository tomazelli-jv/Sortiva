import { DatabaseSync, backup } from "node:sqlite";
import { readdirSync, readFileSync, mkdtempSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const list = (db) =>
  db
    .prepare(
      "select name from sqlite_schema where type='table' and name not like 'sqlite_%' order by name",
    )
    .all()
    .map((x) => x.name);
const snapshot = (db) =>
  Object.fromEntries(
    list(db).map((t) => [
      t,
      createHash("sha256")
        .update(
          JSON.stringify(
            db
              .prepare('select * from "' + t + '"')
              .all()
              .map((x) => JSON.stringify(x))
              .sort(),
          ),
        )
        .digest("hex"),
    ]),
  );
const check = (db) => {
  assert.equal(
    db.prepare("pragma integrity_check").get().integrity_check,
    "ok",
  );
  assert.deepEqual(db.prepare("pragma foreign_key_check").all(), []);
};
export async function verify(db) {
  const root = mkdtempSync("outputs/restore9-"),
    file = root + "/copy.sqlite",
    dest = root + "/restored.sqlite";
  const clean = new DatabaseSync(":memory:");
  const sql = readdirSync("drizzle")
    .filter((x) => x.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync("drizzle/" + f, "utf8"));
  for (const s of sql.slice(0, -1)) clean.exec(s);
  clean.exec("insert into admin_log values(1,'qa')");
  const previous = snapshot(clean);
  clean.exec("begin");
  clean.exec(sql.at(-1));
  clean.exec("rollback");
  assert.deepEqual(snapshot(clean), previous);
  clean.exec(sql.at(-1));
  assert.equal(clean.prepare("select count(*) n from admin_log").get().n, 1);
  check(clean);
  assert.deepEqual(list(clean), list(db));
  for (const t of list(db))
    assert.deepEqual(
      clean
        .prepare('pragma table_info("' + t + '")')
        .all()
        .map((x) => x.name)
        .sort(),
      db
        .prepare('pragma table_info("' + t + '")')
        .all()
        .map((x) => x.name)
        .sort(),
      t,
    );
  clean.close();
  console.log(
    "PASS migrations",
    sql.length,
    "instalação, atualização e rollback",
  );
  check(db);
  const before = snapshot(db);
  await backup(db, file);
  const copy = new DatabaseSync(file, { readOnly: true });
  await backup(copy, dest);
  copy.close();
  const restored = new DatabaseSync(dest, { readOnly: true });
  check(restored);
  assert.deepEqual(snapshot(restored), before);
  for (const t of [
    "draw_results",
    "pix_charges",
    "numbered_orders",
    "draw_entries",
  ])
    assert.ok(restored.prepare("select count(*) n from " + t).get().n);
  restored.close();
  console.log("PASS restauração", list(db).length, "tabelas", root);
}
