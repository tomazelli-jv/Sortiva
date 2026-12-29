import {
  chromium,
  webkit,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { buyer, readCode } from "./buyer-demo.mjs";
export async function visual({ url, db, secret, ok, dir }) {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium
        ? { channel: "chrome" }
        : {
            executablePath: existsSync(webkit.executablePath())
              ? webkit.executablePath()
              : webkit.executablePath().replace("webkit-2405", "webkit-2388"),
          },
    );
    const p = await browser.newPage();
    const errors = [];
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 100));
    });
    p.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
    p.setDefaultTimeout(14000);
    const sizes = [
      [320, 568],
      [360, 800],
      [390, 844],
      [412, 915],
      [768, 1024],
      [1366, 768],
      [1920, 1080],
    ];
    const click = (label) =>
      p.getByText(label, { exact: true }).first().click();
    const shot = async (name) => {
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.waitForTimeout(110);
        const overflow = await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        assert.equal(overflow, 0, name + " " + width + " overflow " + overflow);
        if (width === 390 || width === 1366 || name === "painel")
          await p.screenshot({
            path: dir + "/" + engine.name() + "-" + name + "-" + width + ".png",
            fullPage: true,
          });
      }
      console.log("VISUAL", engine.name(), name);
    };
    try {
      db.exec("UPDATE buyer_otp SET issued=issued-61000");
      await p.goto(url + "/meus-numeros");
      await p.waitForSelector(".access");
      await shot("identificacao");
      await p.fill("[name=cpf]", buyer.cpf);
      await p.fill("[name=phone]", buyer.phone);
      await click("Receber código");
      await p.waitForSelector(".digits");
      await shot("codigo");
      const pin = readCode(db, secret);
      if (!pin) throw Error("Emissão ausente");
      await p
        .locator(".digits input")
        .first()
        .evaluate((el, v) => {
          const d = new DataTransfer();
          d.setData("text", v);
          el.dispatchEvent(
            new ClipboardEvent("paste", {
              clipboardData: d,
              bubbles: true,
              cancelable: true,
            }),
          );
        }, pin);
      if (await p.getByText("Confirmar código", { exact: true }).isDisabled())
        await p.locator(".digits input").first().fill(pin);
      await click("Confirmar código");
      await p.waitForSelector(".card6");
      await shot("painel");
      assert.equal(await p.locator(".card6").count(), 6);
      await p.click('[aria-label="Próxima"]');
      await p.waitForFunction(
        () => document.querySelectorAll(".card6").length === 1,
      );
      assert.equal(await p.locator(".card6").count(), 1);
      await p.click('[aria-label="Anterior"]');
      await p
        .locator(".tabs6")
        .getByText("Confirmadas", { exact: true })
        .click();
      await p.waitForFunction(
        () => document.querySelectorAll(".card6").length === 2,
      );
      assert.equal(await p.locator(".card6").count(), 2);
      await shot("compras");
      await click("Ver detalhes");
      await p.waitForSelector(".timeline6");
      await shot("detalhes");
      await click("Visualizar comprovante");
      await p.waitForSelector(".proof");
      await shot("comprovante");
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        click("Baixar PDF"),
      ]);
      assert.ok(download.suggestedFilename().endsWith(".pdf"));
      await download.saveAs(dir + "/" + engine.name() + "-prova.pdf");
      ok(engine.name() + " download autenticado do comprovante");
      await click("Voltar às compras");
      await p.waitForSelector(".card6");
      await p.waitForFunction(
        () => document.querySelectorAll(".card6").length === 2,
      );
      assert.equal(await p.locator(".card6").count(), 2);
      await click("Por sorteio");
      await p.waitForSelector(".group6");
      assert.equal(await p.locator(".chips span").count(), 5);
      await shot("numeros");
      await p.fill(".numberBox input", "001");
      assert.equal(await p.locator(".chips span").count(), 1);
      await click("Voltar às compras");
      await p.waitForSelector(".card6");
      await p
        .locator(".tabs6")
        .getByText("Aguardando pagamento", { exact: true })
        .click();
      await click("Continuar pagamento");
      await p.waitForSelector(".payPix img");
      await shot("pagamento");
      await click("Voltar às compras");
      await p.waitForSelector(".card6");
      await p.fill('[aria-label="Pesquisar compras"]', "nenhum-pedido");
      await p.waitForSelector(".empty6");
      await shot("vazio");
      await click("Sair");
      await p.waitForSelector(".access");
      assert.deepEqual(errors, []);
      for (const [width, height] of sizes)
        ok(
          engine.name() +
            " " +
            width +
            "x" +
            height +
            " · nove telas, sem overflow",
        );
      ok(
        engine.name() +
          " código, pesquisa, paginação, filtros, detalhes, agrupamento, Pix, saída e console",
      );
    } catch (e) {
      console.log(errors);
      await p.screenshot({ path: dir + "/erro.png", fullPage: true });
      throw e;
    } finally {
      await browser.close();
    }
  }
}
