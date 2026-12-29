import { demoDb } from "./buyer-demo.mjs";
import { readFileSync } from "node:fs";
import { createHmac, createHash } from "node:crypto";
import { empty } from "../app/numbered.ts";
export function seedAdmin(db, secret, n = 5, per = 50, now = Date.now()) {
  const run = (q, ...a) => db.prepare(q).run(...a);
  const date = (ms) => new Date(ms - 10800000).toISOString().slice(0, 16);
  const day = 86400000;
  db.exec("begin immediate");
  try {
    for (let i = 0; i < n; i++) {
      const id = "demo7-" + i;
      if (db.prepare("select id from numbered_draws where id=?").get(id))
        continue;
      const title =
        [
          "Câmera instantânea",
          "Kit café especial",
          "Bicicleta urbana",
          "Caixa de som",
          "Relógio esportivo",
        ][i] || "Teste " + i;
      const c = {
        ...empty,
        title,
        prize: title,
        description: "Demonstração isolada · sem valor comercial",
        price: [1250, 450, 2500, 800, 1590][i % 5],
        count: n > 5 ? 100000 : 250,
        minutes: 1440,
        opens: date(now - day * 130),
        closes: date(now + day * (i + 1)),
        scheduled: date(now + day * (i + 1) + 3600000),
        rules: "Simulação local. Sem valor comercial.",
      };
      run(
        "insert into numbered_draws(id,config,status,version,updated,action) values(?,?,'published',1,?,'publish')",
        id,
        JSON.stringify(c),
        now - i,
      );
      for (let j = 0; j < per; j++) {
        const k = i * per + j,
          person = n === 1 ? 0 : k % 1000,
          oid = id + "-" + j,
          code = "S7-" + String(k).padStart(6, "0"),
          quantity = (j % 4) + 1,
          amount = quantity * c.price,
          created =
            now - ((j * 13 + i * 3) % 105) * day - ((k % 23) + 1) * 3600000,
          paid = created + 300000,
          expires = created + day;
        const nums = Array.from({ length: quantity }, (_, x) => j * 4 + x);
        const participant = createHmac("sha256", secret)
          .update("fiction:" + person)
          .digest("hex");
        run(
          "insert into numbered_orders values(?,?,?,?,'pending',?,?,null)",
          oid,
          id,
          participant,
          amount,
          created,
          expires,
        );
        run(
          "insert into order_details values(?,?,?,?,?,?,?,?,null,'manual',?,?,?,?,?,?,null,'demo',1)",
          oid,
          code,
          oid,
          oid,
          oid,
          ["Lia", "Rui", "Caio", "Bia", "Alice", "Mateus", "Vítor"][
            person % 7
          ] +
            " Exemplo " +
            person,
          "***.***.***-**",
          "(**) *****-****",
          quantity,
          c.price,
          JSON.stringify(nums),
          quantity,
          createHash("sha256").update(c.rules).digest("hex"),
          created,
        );
        if (expires < now)
          run(
            "update numbered_orders set expires=? where id=?",
            now + day,
            oid,
          );
        run(
          "insert into pix_control(orderId,provider,due) values(?,'mock',?)",
          oid,
          now + day * 365,
        );
        if (expires < now)
          run("update numbered_orders set expires=? where id=?", expires, oid);
        const state =
          j === 0 && i === 0
            ? "pending"
            : j % 17 === 4
              ? "expired"
              : j % 19 === 5
                ? "cancelled"
                : j === 6
                  ? "review"
                  : "received";
        run(
          "update pix_control set state=?,gross=?,net=?,checked=?,reason=?,attempts=? where orderId=?",
          state,
          amount,
          j % 29 ? amount - 39 : null,
          state === "expired" ? expires : paid,
          state === "review" ? "Divergência simulada" : null,
          state === "review" ? 8 : 0,
          oid,
        );
        if (state === "received" && j % 13 === 8)
          run(
            "update pix_control set state=?,refunded=?,checked=? where orderId=?",
            j % 2 ? "received" : "refunded",
            j % 2 ? 100 : amount,
            Math.min(now, paid + day * 20),
            oid,
          );
        run(
          "update numbered_audit set at=iif(action like 'pix_%',?,?) where drawId=? and json_extract(details,'$.code')=?",
          paid,
          created,
          id,
          code,
        );
      }
      if (i === 3 || i === 4)
        run(
          "update numbered_draws set status=?,version=2,action=? where id=?",
          i === 3 ? "paused" : "closed",
          i === 3 ? "pause" : "close",
          id,
        );
    }
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}
if (process.argv.includes("--demo")) {
  const { db, secret } = demoDb();
  db.exec(readFileSync("drizzle/0007_admin.sql", "utf8"));
  seedAdmin(db, secret);
  console.log(
    db
      .prepare("select source,count(*) n from ops_orders group by source")
      .all(),
  );
  db.close();
}
