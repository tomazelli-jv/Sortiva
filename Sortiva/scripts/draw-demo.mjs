import { demoDb } from "./buyer-demo.mjs";
import { empty } from "../app/numbered.ts";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
export const sha = (s) => createHash("sha256").update(s).digest("hex");
export function seedDraw(
  db,
  total,
  {
    capacity = total,
    groups,
    open = false,
    cover = false,
    same = false,
    singleBuyer = false,
    fixtureOwner,
    requireFull = false,
    secret = randomUUID(),
    first = 0,
  } = {},
) {
  const statements = new Map();
  const run = (sql, ...args) => {
      if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
      return statements.get(sql).run(...args);
    },
    id = randomUUID(),
    now = Date.now() - 60000,
    slug = "giro-" + id.slice(0, 12),
    dates = (ms) => new Date(ms - 10800000).toISOString().slice(0, 16);
  const c = {
    ...empty,
    requireFull,
    title:
      "Giro especial · " + total.toLocaleString("pt-BR") + " participações",
    prize: "Fone Aura Pro Prata",
    description: "Apuração demonstrativa com pagamentos simulados",
    prizeDescription: "Fone sem fio com estojo de recarga · edição prata",
    cover: cover
      ? "data:image/jpeg;base64," +
        readFileSync("scripts/demo-images/0.jpg").toString("base64")
      : "",
    count: capacity,
    first,
    price: 500,
    max: Math.min(capacity, 500),
    opens: dates(now - 86400000),
    closes: dates(now + 86400000),
    scheduled: dates(now + 90000000),
    rules:
      "Cada número pago e conciliado equivale a uma participação. Simulação sem valor comercial.",
    instructions: "Entre em contato com a equipe de demonstração.",
  };
  db.exec("begin immediate");
  const buyers = [];
  try {
    run(
      "insert into numbered_draws(id,config,status,version,updated,action) values(?,?,'published',1,?,'publish')",
      id,
      JSON.stringify(c),
      now,
    );
    run("update numbered_links set slug=? where drawId=?", slug, id);
    let pos = 0,
      i = 0;
    while (pos < total) {
      const qty =
          groups?.[i] ??
          Math.min(total - pos, total >= 10000 ? 500 : total >= 100 ? 10 : 1),
        oid = randomUUID(),
        session = sha(randomUUID()),
        buyer =
          fixtureOwner ??
          createHmac("sha256", secret)
            .update("demo8:" + id + ":" + (singleBuyer ? 0 : i))
            .digest("hex"),
        amount = qty * c.price,
        numbers = Array.from({ length: qty }, (_, j) => first + pos + j),
        name = same
          ? "Ana Vale"
          : [
              "João Vieira",
              "Pedro Henrique",
              "Maria Silva",
              "Lucas Amaral",
              "Bianca Costa",
              "Alice Rocha",
              "Nina Carvalho",
              "Daniel Reis",
            ][i % 8],
        code = "SV-" + sha(oid).slice(0, 16).toUpperCase();
      if (qty <= 0 || qty > total - pos) throw Error("Quantidade inválida");
      run(
        "insert into numbered_orders values(?,?,?,?,'pending',?,?,null)",
        oid,
        id,
        buyer,
        amount,
        now,
        now + c.minutes * 60000,
      );
      run(
        "insert into order_details values(?,?,?,?,?,?,?,?,null,'manual',?,?,?,?,?,?,null,'demo',1)",
        oid,
        code,
        sha(session),
        randomUUID(),
        sha(oid),
        name,
        "***.***.***-" + String(i % 100).padStart(2, "0"),
        "(**) *****-****",
        qty,
        c.price,
        JSON.stringify(numbers),
        qty,
        sha(c.rules),
        now,
      );
      run(
        "insert into pix_control(orderId,provider,due) values(?,'mock',?)",
        oid,
        Date.now() + 315360000000,
      );
      run(
        "update pix_charges set externalId=? where orderId=?",
        "demo8_" + oid,
        oid,
      );
      run(
        "update pix_control set state='received',gross=?,net=?,checked=? where orderId=?",
        amount,
        amount - 25,
        now + 1000,
        oid,
      );
      buyers.push({ oid, buyer, session, code, numbers });
      pos += qty;
      i++;
    }
    if (!open)
      run(
        "update numbered_draws set status='closed',version=2,updated=?,action='close' where id=?",
        Date.now(),
        id,
      );
    db.exec("commit");
    return { id, slug, buyers };
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}
if (process.argv.includes("--new-demo8")) {
  const { db, secret } = demoDb();
  db.exec(readFileSync("drizzle/0008_draws.sql", "utf8"));
  for (const [n, capacity, groups] of [
    [20, 1000, [10, 5, 3, 2]],
    [700, 1000],
    [80000, 100000],
  ]) {
    const { id, slug } = seedDraw(db, n, {
      capacity,
      groups,
      secret,
      cover: true,
    });
    console.log(
      n,
      "http://127.0.0.1:5293/apuracao?id=" + id,
      "http://127.0.0.1:5293/sorteio/" + slug,
    );
  }
  db.close();
}
