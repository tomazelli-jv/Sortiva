import assert from "node:assert/strict";
import { digest } from "../app/spin.ts";
import { provider } from "../app/payment-provider.ts";
export async function auditPix({
  url,
  secret,
  db,
  ok,
  request,
  reserve,
  get,
  sessions,
  maintenance,
  restart,
}) {
  const token = await digest("local-pix:" + secret);
  const hook = async (
    id,
    key = crypto.randomUUID(),
    event = "PAYMENT_RECEIVED",
    auth = token,
    retries = 0,
  ) => {
    const res = await fetch(url + "/api/asaas", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "asaas-access-token": auth,
      },
      body: JSON.stringify({
        id: key,
        event,
        payment: { id, status: "RECEIVED", value: 1 },
      }),
    });
    if (res.status === 503 && retries < 2) {
      const msg = await res.text();
      console.log(
        "Webhook 503",
        msg.slice(0, 90).replace(/[\w-]{24,}/g, "***"),
      );
      await new Promise((r) => setTimeout(r, 500));
      return hook(id, key, event, auth, retries + 1);
    }
    return res;
  };
  const find = (code) =>
    db
      .prepare(
        "SELECT f.*,o.status,c.externalId FROM pix_control f JOIN numbered_orders o ON o.id=f.orderId JOIN pix_charges c ON c.orderId=o.id JOIN order_details x ON x.orderId=o.id WHERE x.code=?",
      )
      .get(code);
  const change = (r, status = "RECEIVED", delta = 0) =>
    db
      .prepare("UPDATE pix_mock SET status=?,value=value+?,paid=? WHERE id=?")
      .run(status, delta, Date.now(), r.externalId);
  const due = (r) =>
    db
      .prepare("UPDATE pix_control SET due=0,lease=0 WHERE orderId=?")
      .run(r.orderId);
  const tickets = (r, state) =>
    db
      .prepare(
        "SELECT count(*) n FROM numbered_tickets WHERE orderId=? AND state=?",
      )
      .get(r.orderId, state).n;
  const expire = (r) =>
    db
      .prepare("UPDATE numbered_orders SET expires=created+1 WHERE id=?")
      .run(r.orderId);
  assert.equal(
    provider(
      null,
      {
        SORTIVA_STAGE: "production",
        PAYMENT_PROVIDER: "mock",
        LOCAL_PIX: "isolated-demo",
        PAYMENT_ENVIRONMENT: "local",
      },
      "localhost",
    ),
    undefined,
  );
  assert.equal(
    provider(null, {
      SORTIVA_STAGE: "homologacao",
      PAYMENT_PROVIDER: "asaas",
      PAYMENT_ENVIRONMENT: "sandbox",
      ASAAS_API_KEY: "$aact_prod_fake",
    }),
    undefined,
  );
  ok("produção e chave de produção bloqueadas");
  const users = await sessions(18);
  const b = reserve("a", [11, 12]);
  const replies = await Promise.all(
    Array.from({ length: 20 }, () => request(b, users[0])),
  );
  const first = replies[0].order;
  assert.ok(first, JSON.stringify(replies.map((r) => r.http)));
  assert.ok(replies.every((r) => r.order?.code === first.code));
  assert.equal(db.prepare("SELECT count(*) n FROM pix_mock").get().n, 1);
  ok("A · 20 criações, uma cobrança");
  const row = find(first.code);
  const view = (await get("a", users[0], first.code)).order;
  assert.match(view.pix.payload, /^SORTIVA-TESTE/);
  assert.equal(view.amount, 1000);
  assert.ok(!JSON.stringify(view).includes(secret) && !view.pix.customer);
  assert.equal((await get("a", users[1], first.code)).order, null);
  ok("recuperação do código e isolamento");
  assert.equal(
    (await hook(row.externalId, undefined, undefined, "invalid")).status,
    403,
  );
  assert.equal((await hook(row.externalId, undefined, "INVALID")).status, 400);
  await hook(row.externalId);
  assert.equal(find(first.code).status, "pending");
  ok("autenticação, estrutura e confirmação independente");
  change(row);
  const key = crypto.randomUUID();
  globalThis.qaPhase="D";
  const batch = await Promise.all(
    Array.from({ length: 100 }, () => hook(row.externalId, key)),
  );
  globalThis.qaPhase="";
  assert.equal(batch.filter((r) => r.ok).length, 100);
  assert.equal(find(first.code).status, "paid");
  assert.equal(tickets(row, "sold"), 2);
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM numbered_audit WHERE action='paid'")
      .get().n,
    1,
  );
  ok("B · 100 eventos iguais, uma venda");
  await hook(row.externalId, undefined, "PAYMENT_CREATED");
  assert.equal(find(first.code).status, "paid");
  ok("evento fora de ordem");
  async function create(i) {
    const res = await request(reserve("b", [i], 0, i), users[i]);
    assert.ok(res.order, res.error);
    return { ...find(res.order.code), code: res.order.code };
  }
  const c = await create(1);
  change(c);
  expire(c);
  globalThis.qaPhase="E";
  await Promise.all([maintenance(), hook(c.externalId)]);
  globalThis.qaPhase="";
  assert.equal(find(c.code).state, "review");
  assert.equal(tickets(c, "reserved"), 1);
  ok("C · pagamento e expiração preservam os números");
  const d = await create(2);
  change(d);
  await Promise.all([
    request({ op: "cancel", slug: "b", code: d.code }, users[2]),
    hook(d.externalId),
  ]);
  assert.equal(find(d.code).status, "paid");
  assert.equal(tickets(d, "sold"), 1);
  ok("D · confirmação e cancelamento concorrentes");
  const e = await create(3);
  change(e);
  await hook(e.externalId);
  assert.equal(find(e.code).status, "paid");
  ok("E · webhook sem navegador");
  const f = await create(4);
  change(f);
  due(f);
  const { runMaintenance } = await import("./order-maintenance.mjs");
  const timer = runMaintenance(Number(new URL(url).port), secret);
  try {
    for (let i = 0; i < 35 && find(f.code).status !== "paid"; i++)
      await new Promise((resolve) => setTimeout(resolve, 1000));
  } finally {
    clearInterval(timer);
  }
  assert.equal(find(f.code).status, "paid");
  ok("F · conciliação sem webhook");
  db.exec(
    "CREATE TRIGGER lost_external BEFORE UPDATE OF externalId ON pix_charges BEGIN SELECT RAISE(ABORT,'lost'); END",
  );
  const g = await create(5);
  db.exec("DROP TRIGGER lost_external");
  assert.equal(g.state, "review");
  due(g);
  await maintenance();
  assert.match(find(g.code).externalId, /^sim_/);
  assert.equal(
    db.prepare("SELECT count(*) n FROM pix_mock WHERE ref=?").get(g.orderId).n,
    1,
  );
  ok("G · falha de persistência externa recuperada por referência");
  const h = await create(6);
  expire(h);
  await maintenance();
  assert.equal(find(h.code).status, "expired");
  assert.equal(tickets(h, "reserved"), 0);
  ok("expiração após encerramento confirmado");
  const j = await create(7);
  await request({ op: "cancel", slug: "b", code: j.code }, users[7]);
  assert.equal(find(j.code).status, "cancelled");
  change(j);
  await hook(j.externalId);
  assert.equal(find(j.code).state, "review");
  assert.equal(tickets(j, "sold"), 0);
  ok("pagamento após cancelamento");
  for (const i of [8, 9]) {
    const t = await create(i);
    change(t, "RECEIVED", i === 8 ? 1 : -1);
    await hook(t.externalId);
    assert.equal(find(t.code).state, "review");
    assert.equal(tickets(t, "sold"), 0);
  }
  ok("valores a maior e a menor");
  change(e, "PARTIAL");
  await hook(e.externalId, undefined, "PAYMENT_PARTIALLY_REFUNDED");
  assert.equal(find(e.code).state, "review");
  change(e, "REFUNDED");
  await hook(e.externalId, undefined, "PAYMENT_REFUNDED");
  assert.equal(find(e.code).status, "refunded");
  assert.equal(tickets(e, "sold"), 1);
  ok("devolução parcial e total sem revenda");
  const k = await create(10);
  db.prepare("UPDATE pix_mock SET offline=1 WHERE ref=?").run(k.orderId);
  expire(k);
  await maintenance();
  assert.equal(tickets(k, "reserved"), 1);
  assert.equal(find(k.code).state, "review");
  ok("indisponibilidade preserva reserva");
  await hook("sim_unknown");
  assert.ok(db.prepare("SELECT count(*) n FROM pix_unmatched").get().n);
  ok("evento sem pedido registrado");
  const t = await create(11);
  db.prepare("DELETE FROM numbered_tickets WHERE orderId=?").run(t.orderId);
  change(t);
  await hook(t.externalId);
  assert.equal(find(t.code).state, "review");
  ok("bilhete indisponível impede venda");
  const swapped = await create(12);
  db.prepare("UPDATE pix_mock SET ref=?,status='RECEIVED' WHERE id=?").run(
    crypto.randomUUID(),
    swapped.externalId,
  );
  await hook(swapped.externalId);
  assert.equal(find(swapped.code).state, "review");
  assert.equal(tickets(swapped, "sold"), 0);
  ok("referência de outro pedido não concede números");
  url = await restart();
  assert.equal((await get("a", users[0], first.code)).order.status, "paid");
  ok("persistência financeira após reinício");
}
