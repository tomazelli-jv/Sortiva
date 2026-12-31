import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createHash, createDecipheriv } from "node:crypto";
export function demoDb() {
  const dir = (/^qa9-\d+$/.test(process.env.SORTIVA_QA_DIR || "") ? "outputs/"+process.env.SORTIVA_QA_DIR : "outputs/public-demo") + "/state/v3/d1/miniflare-D1DatabaseObject/";
  const file = readdirSync(dir).find((n) => /^[0-9a-f]{64}\.sqlite$/.test(n));
  if (!file) throw Error("Base de demonstração indisponível");
  const db = new DatabaseSync(dir + file);
  db.exec("PRAGMA busy_timeout=10000");
  if (
    !db.prepare("SELECT 1 FROM numbered_draws WHERE id='isolated-demo'").get()
  )
    throw Error("Base inválida");
  const secret = readFileSync(".dev.vars", "utf8").match(
    /^CHECKOUT_SECRET=([a-f0-9]{64})/m,
  )?.[1];
  if (!secret) throw Error("Segredo local ausente");
  return { db, secret };
}
export function readCode(db, secret, request) {
  const row = db
    .prepare(
      "SELECT request,sealed FROM buyer_otp WHERE used IS NULL AND sealed IS NOT NULL AND expires>? AND (? IS NULL OR request=?) ORDER BY issued DESC LIMIT 1",
    )
    .get(Date.now(), request ?? null, request ?? null);
  if (!row) return null;
  const data = Buffer.from(row.sealed, "hex");
  const dec = createDecipheriv(
    "aes-256-gcm",
    createHash("sha256")
      .update("contact:" + secret)
      .digest(),
    data.subarray(0, 12),
  );
  dec.setAuthTag(data.subarray(-16));
  const raw = Buffer.concat([
    dec.update(data.subarray(12, -16)),
    dec.final(),
  ]).toString();
  if (raw.startsWith("demo-otp:" + row.request + ":")) return raw.slice(-6);
  return null;
}
export const buyer = {
  name: "Marina Exemplo",
  cpf: "10000000108",
  phone: "11900000001",
  confirmation: "11900000001",
  email: "marina@example.invalid",
  rules: true,
  privacy: true,
};
export async function seed({
  db,
  secret,
  url = (process.env.SORTIVA_QA_PORT === "5294" ? "http://127.0.0.1:5294" : "http://127.0.0.1:5293") + "",
  slug = "fone-aura-prata",
  testing = false,
}) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw Error("Somente local");
  const draw = db
    .prepare(
      "SELECT d.id,d.config FROM numbered_draws d JOIN numbered_links l ON l.drawId=d.id WHERE l.slug=?",
    )
    .get(slug);
  if (
    !draw ||
    (!testing && draw.id !== "isolated-demo") ||
    (testing && draw.id !== "ui")
  )
    throw Error("Sorteio de teste ausente");
  const c = JSON.parse(draw.config);
  const call = async (body, cookie = "", extra = {}) => {
    const r = await fetch(url + "/api/pedidos", {
      method: "POST",
      redirect: "error",
      headers: {
        "content-type": "application/json",
        "x-sortiva": "checkout",
        cookie,
        ...extra,
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error("Operação da demonstração recusada " + r.status);
    return {
      data: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  };
  const maintenance = () =>
    call({ op: "maintenance" }, "", {
      "x-maintenance": createHash("sha256")
        .update("maintenance:" + secret)
        .digest("hex"),
    });
  const output = [];
  await maintenance();
  for (const [i, kind] of [
    "paid",
    "paid",
    "cancelled",
    "expired",
    "late",
    ...(testing ? ["refunded"] : []),
    "pending",
  ].entries()) {
    const key = "60000000-0000-4000-8000-00000000000" + i;
    const prior = db
      .prepare(
        "SELECT o.status FROM order_details x JOIN numbered_orders o ON x.orderId=o.id WHERE x.idem=? AND o.drawId=? ORDER BY o.created DESC LIMIT 1",
      )
      .get(key, draw.id);
    if (prior && (kind !== "pending" || prior.status === "pending")) continue;
    const { cookie } = await call({ op: "recover", slug });
    const manual = [];
    for (let n = testing ? 0 : 300; n < 1000 && manual.length < i + 2; n++)
      if (
        !db
          .prepare("SELECT 1 FROM numbered_tickets WHERE drawId=? AND number=?")
          .get(draw.id, n)
      )
        manual.push(n);
    const { data } = await call(
      {
        op: "reserve",
        slug,
        key,
        manual,
        auto: 0,
        buyer,
        unit: c.price,
        total: c.price * manual.length,
        minutes: c.minutes,
        regulation: c.rules,
      },
      cookie,
    );
    const code = data.order.code;
    const r = db
      .prepare("SELECT orderId FROM order_details WHERE code=?")
      .get(code);
    if (!data.order.pix?.payload) throw Error("Simulador desativado");
    const set = async (status) => {
      db.prepare(
        "UPDATE pix_mock SET status=?,paid=?,value=value+? WHERE ref=?",
      ).run(status, Date.now(), kind === "late" ? 1 : 0, r.orderId);
      db.prepare("UPDATE pix_control SET due=0 WHERE orderId=?").run(r.orderId);
      await maintenance();
    };
    if (kind === "cancelled") await call({ op: "cancel", slug, code }, cookie);
    if (kind === "expired") {
      db.prepare("UPDATE numbered_orders SET expires=created+1 WHERE id=?").run(
        r.orderId,
      );
      await maintenance();
    }
    if (["paid", "late", "refunded"].includes(kind)) await set("RECEIVED");
    if (kind === "refunded") await set("REFUNDED");
    const state = db
      .prepare("SELECT status FROM numbered_orders WHERE id=?")
      .get(r.orderId).status;
    if (state !== kind)
      throw Error("Estado inesperado " + state + " para " + kind);
    output.push({ kind, code, cookie, manual });
  }
  return output;
}
