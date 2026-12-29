import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { seed, buyer, readCode } from "./buyer-demo.mjs";
import { messenger } from "../app/buyer-auth.ts";
import { digest } from "../app/spin.ts";
export async function auditBuyer({
  url,
  db,
  secret,
  ok,
  dir,
  get,
  reserve,
  request,
  sessions,
}) {
  const records = await seed({ db, secret, url, slug: "ui", testing: true });
  const [paid, other, cancelled, expired, late, refund, pending] = records;
  ok("cenário isolado com sete pedidos");
  if (process.argv.includes("--visual")) {
    const { visual } = await import("./buyer-visual.mjs");
    return visual({ url, db, secret, ok, dir, records });
  }
  async function area(
    cookie = "",
    op = "list",
    extra = {},
    origin = url,
    retry = 0,
  ) {
    const r = await fetch(url + "/api/pedidos/area", {
      method: "POST",
      headers: {
        "x-sortiva": "buyer",
        "content-type": "application/json",
        cookie,
        origin,
      },
      body: JSON.stringify({ op, ...extra }),
    });
    if (r.status >= 500) {
      console.log("HTTP", op, r.status, r.headers.get("content-type"));
      if (retry < 2 && ["list", "detail", "group", "pdf"].includes(op))
        return area(cookie, op, extra, origin, retry + 1);
    }
    const cookies = r.headers.getSetCookie();
    const file = r.headers.get("content-type")?.includes("pdf");
    const json = file ? {} : await r.json().catch(() => ({}));
    return {
      ...json,
      status: r.status,
      cookies,
      cache: r.headers.get("cache-control"),
      cookie: cookies.map((c) => c.split(";")[0]).join("; "),
      bytes: file ? new Uint8Array(await r.arrayBuffer()) : null,
    };
  }
  db.prepare("DELETE FROM buyer_sessions WHERE hash=?").run(
    await digest(paid.cookie.split("=")[1]),
  );
  const list = await area(paid.cookie);
  assert.equal(list.items?.length, 1, JSON.stringify(list));
  assert.equal(list.items[0].code, paid.code);
  assert.equal(list.verified, false);
  ok("sessão de checkout restrita ao próprio contexto");
  assert.equal(
    (await area(paid.cookie, "detail", { code: other.code })).status,
    404,
  );
  assert.equal(
    (await area(paid.cookie, "pdf", { code: other.code })).status,
    404,
  );
  assert.equal((await area("", "detail", { code: paid.code })).status, 401);
  ok("isolamento e comprovante protegido por sessão");
  const [stranger] = await sessions(1);
  const x = reserve("x", [78]);
  x.buyer = { ...buyer, phone: "11900000002", confirmation: "11900000002" };
  assert.equal((await request(x, stranger)).http, 200);
  assert.equal((await area(stranger)).items.length, 1);
  assert.equal(
    (await area(stranger, "group", { code: paid.code })).status,
    404,
  );
  ok("mesmo CPF em outro checkout não concede histórico");
  const initial = await area();
  assert.ok(
    initial.login &&
      initial.cookies[0].includes("HttpOnly") &&
      initial.cookies[0].includes("SameSite=Strict"),
  );
  const dev = initial.cookie;
  const ask = (phone = buyer.phone) =>
    area(dev, "request", { cpf: buyer.cpf, phone });
  const confirm = (r, otp, cookie = dev) =>
    area(cookie, "confirm", { request: r.request, otp });
  const reset = () => db.exec("UPDATE buyer_otp SET issued=issued-61000");
  const otp = (r) => readCode(db, secret, r.request);
  assert.equal(
    (
      await area(
        dev,
        "request",
        { cpf: buyer.cpf, phone: buyer.phone },
        "https://invalid.test",
      )
    ).status,
    403,
  );
  assert.equal(
    (await area(dev, "list", { cpf: buyer.cpf, phone: buyer.phone })).login,
    true,
  );
  ok("CSRF bloqueado, sem acesso apenas por dados pessoais");
  const a = await ask(),
    old = otp(a);
  assert.ok(old && a.ttl === 300 && !JSON.stringify(a).includes(old));
  assert.equal((await ask()).status, 429);
  assert.equal((await confirm(a, old, stranger)).status, 400);
  ok("código protegido, vinculado e intervalo mínimo de reenvio");
  reset();
  const b = await ask();
  assert.equal((await confirm(a, old)).status, 400);
  assert.equal((await confirm(b, "00000x")).status, 400);
  ok("reenvio invalida a solicitação anterior e rejeita código malformado");
  db.prepare("UPDATE buyer_otp SET expires=1 WHERE request=?").run(b.request);
  assert.equal((await confirm(b, "000000")).status, 410);
  ok("expiração do código");
  reset();
  const c = await ask(),
    valid = otp(c);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await confirm(c, valid === "000000" ? "111111" : "000000")).status,
      400,
    );
  assert.equal((await confirm(c, valid)).status, 429);
  ok("cinco erros invalidam o código");
  reset();
  const d = await ask(),
    pin = otp(d);
  const race = await Promise.all([confirm(d, pin), confirm(d, pin)]);
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert.equal((await confirm(d, pin)).status, 400);
  assert.equal(otp(d), null);
  ok("confirmação atômica e código de uso único");
  const verified = dev + "; " + race.find((r) => r.ok).cookie;
  const result = await area(verified);
  assert.ok(result.verified);
  assert.equal(result.count, 7);
  assert.equal(result.items.length, 6);
  assert.ok(
    !JSON.stringify(result).includes(buyer.phone) &&
      !JSON.stringify(result).includes(buyer.cpf) &&
      !JSON.stringify(result).includes("sessionHash") &&
      result.cache.includes("no-store"),
  );
  ok("acesso em outro dispositivo, privacidade e cache privado");
  const info = async (r) =>
    (await area(verified, "detail", { code: r.code })).order;
  for (const r of [paid, cancelled, expired, late, refund, pending]) {
    const o = await info(r);
    assert.equal(o.status, r.kind);
    assert.deepEqual(o.numbers, r.manual);
    assert.equal(o.email, "m•••@e•••");
    if (r !== paid)
      assert.equal((await area(verified, "pdf", { code: r.code })).status, 404);
    ok("detalhes autorizados · " + r.kind);
  }
  const grouped = await area(verified, "group", { code: paid.code });
  assert.equal(grouped.items.flatMap((o) => o.numbers).length, 5);
  ok("agrupamento somente dos números pagos");
  const before = (await get("ui", pending.cookie, pending.code)).order;
  const recovered = await info(pending);
  assert.equal(recovered.expires, before.expires);
  assert.equal(recovered.pix.payload, before.pix.payload);
  assert.deepEqual(recovered.numbers, before.numbers);
  assert.equal(
    (await area(verified, "verify", { code: pending.code })).status,
    200,
  );
  assert.equal((await info(pending)).status, "pending");
  ok("mesma cobrança, prazo e números ao retomar Pix");
  const pdf = await area(verified, "pdf", { code: paid.code });
  assert.equal(Buffer.from(pdf.bytes).subarray(0, 4).toString(), "%PDF");
  assert.ok(pdf.cache.includes("no-store"));
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(pdf.bytes);
  assert.ok(doc.getPage(0).node.Resources().toString().includes("/Image-"));
  ok("imagem do prêmio incorporada ao PDF");
  writeFileSync(dir + "/comprovante.pdf", pdf.bytes);
  ok("download de PDF oficial do pedido de teste");
  assert.equal(
    (await area(verified, "cancel", { code: pending.code })).status,
    200,
  );
  assert.equal((await info(pending)).status, "cancelled");
  ok("cancelamento autorizado via fluxo financeiro");
  assert.equal(
    (
      await fetch(url + "/api", {
        method: "POST",
        headers: { cookie: verified, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "numbered", op: "orders", id: "ui" }),
      })
    ).ok,
    false,
  );
  ok("sessão do comprador não autoriza administração");
  await area(verified, "logout");
  assert.equal((await area(verified, "pdf", { code: paid.code })).status, 401);
  assert.equal((await get("ui", dev, paid.code)).http, 401);
  await area(paid.cookie, "logout");
  assert.equal((await get("ui", paid.cookie, paid.code)).http, 401);
  ok("logout revoga cookies inclusive no checkout");
  db.prepare("UPDATE buyer_sessions SET expires=1 WHERE hash=?").run(
    await digest(other.cookie.split("=")[1]),
  );
  assert.equal(
    (await area(other.cookie, "detail", { code: other.code })).status,
    401,
  );
  ok("sessão expirada");
  const newDev = (await area()).cookie;
  const unregistered = await area(newDev, "request", {
    cpf: buyer.cpf,
    phone: "11900000003",
  });
  assert.deepEqual(Object.keys(unregistered).sort(), Object.keys(a).sort());
  const blank = await confirm(unregistered, otp(unregistered), newDev);
  assert.equal((await area(newDev + "; " + blank.cookie)).items.length, 0);
  ok("resposta uniforme e identidade verificada sem compras");
  db.prepare("UPDATE buyer_sessions SET expires=1 WHERE hash=?").run(
    await digest(blank.cookie.split("=")[1]),
  );
  assert.equal((await area(newDev + "; " + blank.cookie)).status, 401);
  ok("expiração da verificação em outro dispositivo");
  assert.equal(
    (await area(newDev, "request", { cpf: buyer.cpf, phone: "11900000004" }))
      .status,
    429,
  );
  ok("limite acumulado por identificação protegida");
  assert.equal(
    messenger(
      {
        SORTIVA_STAGE: "production",
        OTP_PROVIDER: "demo",
        LOCAL_PIX: "isolated-demo",
      },
      "localhost",
      secret,
    ),
    undefined,
  );
  assert.equal(
    messenger(
      {
        SORTIVA_STAGE: "homologacao",
        OTP_PROVIDER: "demo",
        LOCAL_PIX: "isolated-demo",
      },
      "site.invalid",
      secret,
    ),
    undefined,
  );
  ok("provedor local bloqueado fora da demonstração");
}
