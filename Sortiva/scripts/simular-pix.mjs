import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { digest } from "../app/spin.ts";
const path = "outputs/public-demo/state/v3/d1/miniflare-D1DatabaseObject/";
const file = readdirSync(path).find((n) => /^[0-9a-f]{64}\.sqlite$/.test(n));
if (!file) throw Error("Demonstração local ausente");
const db = new DatabaseSync(path + file, { enableForeignKeyConstraints: true });
db.exec("PRAGMA busy_timeout=5000");
const [, , code, action] = process.argv;
const sql =
  "SELECT x.code,m.id,m.ref,m.status FROM pix_mock m JOIN order_details x ON x.orderId=m.ref JOIN numbered_orders o ON o.id=m.ref JOIN pix_control f ON f.orderId=m.ref WHERE o.drawId='isolated-demo' AND f.provider='mock'";
if (!code) {
  console.table(
    db
      .prepare(sql + " ORDER BY o.created DESC LIMIT 12")
      .all()
      .map(({ code, status }) => ({ code, status })),
  );
  process.exit(0);
}
const r = db.prepare(sql + " AND x.code=?").get(code);
if (!r) throw Error("Código simulado inválido");
const secret = readFileSync(".dev.vars", "utf8").match(
  /^CHECKOUT_SECRET=([a-f0-9]{64})/m,
)?.[1];
if (!secret) throw Error("Segredo ausente");
const token = await digest("local-pix:" + secret);
const key = crypto.randomUUID();
async function send(event = "PAYMENT_RECEIVED") {
  const res = await fetch("http://127.0.0.1:5293/api/asaas", {
    method: "POST",
    redirect: "error",
    headers: {
      "content-type": "application/json",
      "asaas-access-token": token,
    },
    body: JSON.stringify({ id: key, event, payment: { id: r.id } }),
  });
  console.log("Notificação local", res.status);
}
if (
  [
    "aprovar",
    "atrasado",
    "divergente",
    "devolver",
    "parcial",
    "sem-webhook",
    "duplicado",
  ].includes(action)
) {
  const status =
    action === "devolver"
      ? "REFUNDED"
      : action === "parcial"
        ? "PARTIAL"
        : "RECEIVED";
  db.prepare(
    "UPDATE pix_mock SET status=?,value=value+?,paid=?,offline=0 WHERE ref=?",
  ).run(
    status,
    action === "divergente" ? 1 : 0,
    action === "atrasado" ? Date.now() + 3 * 86400000 : Date.now(),
    r.ref,
  );
  if (action !== "sem-webhook")
    await send(
      action === "devolver"
        ? "PAYMENT_REFUNDED"
        : action === "parcial"
          ? "PAYMENT_PARTIALLY_REFUNDED"
          : "PAYMENT_RECEIVED",
    );
  if (action === "duplicado") await send();
} else if (action === "expirar")
  db.prepare(
    "UPDATE numbered_orders SET expires=created+1 WHERE id=? AND status='pending'",
  ).run(r.ref);
else if (action === "fora-de-ordem" || action === "pendente")
  await send("PAYMENT_CREATED");
else if (["offline", "online", "falha"].includes(action)) {
  const toggle = (v) =>
    db.prepare("UPDATE pix_mock SET offline=? WHERE ref=?").run(v, r.ref);
  toggle(action === "online" ? 0 : 1);
  if (action === "falha") {
    try {
      await send();
    } finally {
      toggle(0);
    }
  }
} else throw Error("Ação inválida. Consulte PAGAMENTOS.md");
db.prepare("UPDATE pix_control SET due=0 WHERE orderId=?").run(r.ref);
db.close();
