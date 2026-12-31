import { buyer } from "../scripts/buyer-demo.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { chromium } from "../outputs/qa/node_modules/playwright-core/index.mjs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(13000);
  const errors = [];
  p.on("pageerror", () => errors.push("erro"));
  await p.goto(
    (process.env.SORTIVA_QA_PORT === "5294"
      ? "http://127.0.0.1:5294"
      : "http://127.0.0.1:5293") + "/sorteio/fone-aura-prata",
  );
  await p.locator(".buyerLink").first().click();
  await p.waitForSelector(".access");
  await p.fill("[name=cpf]", buyer.cpf);
  await p.fill("[name=phone]", buyer.phone);
  await p.getByText("Receber código", { exact: true }).click();
  await p.waitForSelector(".digits");
  const code = execFileSync(process.execPath, ["scripts/consultar-otp.mjs"], {
    encoding: "utf8",
  }).trim();
  assert.ok(/^\d{6}$/.test(code));
  await p.keyboard.type(code);
  await p.getByText("Confirmar código", { exact: true }).click();
  await p.waitForSelector(".card6");
  assert.equal(await p.locator(".card6").count(), 6);

  assert.equal(await p.locator(".card6 .pending").count(), 1);
  await p.locator(".tabs6").getByText("Confirmadas", { exact: true }).click();
  await p.waitForFunction(
    () => document.querySelectorAll(".card6 .paid").length === 2,
  );
  assert.equal(await p.locator(".card6 .paid").count(), 2);
  await p.screenshot({ path: "outputs/comprador-demo.png", fullPage: true });
  await p.getByText("Sair", { exact: true }).click();
  await p.waitForSelector(".access");
  assert.equal(errors.length, 0);
  console.log(
    "PASS acesso via cabeçalho, OTP do terminal, seis pedidos na primeira página e saída",
  );
} finally {
  await browser.close();
}
