import { test } from "node:test";
import assert from "node:assert/strict";
import { provider } from "../app/payment-provider.ts";
const config = {
  SORTIVA_STAGE: "homologacao",
  PAYMENT_ENVIRONMENT: "sandbox",
  PAYMENT_PROVIDER: "asaas",
  ASAAS_API_KEY: "$aact_hmlg_" + crypto.randomUUID(),
  ASAAS_WEBHOOK_TOKEN: crypto.randomUUID(),
};
const p = provider(null, config);
function fake(t, handler) {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.ok(url.startsWith("https://api-sandbox.asaas.com/v3/"));
    assert.equal(init.headers.access_token, config.ASAAS_API_KEY);
    assert.equal(init.redirect, "error");
    return Response.json(handler(url, init));
  });
}
test("contrato local · cliente existente sem novo POST", (t) => {
  fake(t, (url, init) => {
    assert.equal(init.method, "GET");
    return { data: [{ id: "cus_demo", externalReference: "ref" }] };
  });
  return p.customer("ref", {}).then((id) => assert.equal(id, "cus_demo"));
});
test("contrato local · timeout após POST sem reenvio, busca pela referência", async (t) => {
  let posts = 0;
  fake(t, (url, init) => {
    if (init.method === "POST") {
      posts++;
      const b = JSON.parse(init.body);
      assert.equal(b.value, 25.01);
      assert.equal(b.billingType, "PIX");
      assert.equal(b.externalReference, "ref");
      throw new DOMException("timeout", "TimeoutError");
    }
    assert.match(url, /payments\?externalReference=ref$/);
    return { data: [{ id: "pay_demo", externalReference: "ref" }] };
  });
  await assert.rejects(p.create("ref", "cus_demo", 2501, Date.now()), {
    name: "TimeoutError",
  });
  assert.equal(await p.locate("ref"), "pay_demo");
  assert.equal(posts, 1);
});
test("contrato local · referência ambígua bloqueada", async (t) => {
  fake(t, () => ({ data: [{}, {}] }));
  await assert.rejects(p.locate("ref"));
});
test("contrato local · QR e centavos sem estimar taxa", async (t) => {
  fake(t, (url) =>
    url.endsWith("pixQrCode")
      ? { payload: "simulado", encodedImage: "YWJj" }
      : { value: 19.9, billingType: "PIX", status: "RECEIVED" },
  );
  assert.equal((await p.qr("pay_demo")).payload, "simulado");
  const data = await p.read("pay_demo");
  assert.equal(data.amount, 1990);
  assert.equal(data.net, null);
});
test("contrato local · outra moeda e modalidade rejeitadas", async (t) => {
  fake(t, (url) =>
    url.endsWith("1")
      ? { currency: "USD", billingType: "PIX" }
      : { currency: "BRL", billingType: "BOLETO" },
  );
  for (const id of ["1", "2"]) assert.equal((await p.read(id)).valid, false);
});
test("contrato local · produção e host remoto sem simulador", () => {
  for (const host of ["exemplo.com", "127.0.0.1"])
    assert.equal(
      provider(
        null,
        {
          ...config,
          PAYMENT_PROVIDER: "mock",
          LOCAL_PIX: "isolated-demo",
          PAYMENT_ENVIRONMENT: "local",
          SORTIVA_STAGE: host === "127.0.0.1" ? "production" : "homologacao",
        },
        host,
      ),
      undefined,
    );
});
