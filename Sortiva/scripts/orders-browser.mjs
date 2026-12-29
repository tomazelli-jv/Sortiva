import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  chromium,
  webkit,
} from "../outputs/qa/node_modules/playwright-core/index.mjs";
export async function browserAudit({
  url,
  pwd,
  buyer,
  ok,
  dir,
  db,
  maintenance,
}) {
  const pix = process.argv.includes("--pix");
  for (const mobile of [false, true]) {
    const engine = mobile ? webkit : chromium;
    const browser = await engine.launch(
      mobile
        ? {
            executablePath: existsSync(webkit.executablePath())
              ? webkit.executablePath()
              : webkit.executablePath().replace("webkit-2405", "webkit-2388"),
          }
        : { channel: "chrome" },
    );
    const mode = mobile ? "mobile" : "desktop";
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 960 },
      hasTouch: mobile,
    });
    const errors = [];
    function watch(page) {
      page.setDefaultTimeout(12000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (e) => {
        if (e.type() === "error" && !/ERR_FAILED/.test(e.text()))
          errors.push(e.text());
      });
      page.on("dialog", (d) => d.accept());
    }
    watch(p);
    const click = (page, name) =>
      page.getByText(name, { exact: true }).first().click();
    const shot = async (name) => {
      await p.waitForTimeout(350);
      await p.screenshot({
        path: dir + "/" + name + "-" + mode + ".png",
        fullPage: true,
      });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    };
    try {
      await p.goto(url + "/sorteio/ui");
      await p.click(pix && mobile ? "#ticket-3" : "#ticket-2");
      await p.click(".payRow button.purple");
      await click(p, "Identificar comprador");
      const next = p.locator(".checkoutCard button.purple");
      await next.click();
      await p.locator("[aria-invalid=true]").first().waitFor();
      for (const [k, v] of Object.entries(buyer)) {
        const input = p.locator("[name=" + k + "]").last();
        if (v === true) await input.check();
        else await input.fill(v);
      }
      assert.match(
        await p.inputValue("[name=cpf]"),
        /^\d{3}\.\d{3}\.\d{3}-\d{2}$/,
      );
      await p.evaluate(() => window.scrollTo(0, 0));
      await shot("checkout");
      await next.click();
      await click(p, "Editar dados");
      assert.equal(await p.inputValue("[name=name]"), buyer.name);
      await next.click();
      ok(mode + " identificação, máscaras, retorno e confirmação");
      const attempts = [];
      if (mobile)
        await p.route("**/api/pedidos", async (r) => {
          if (r.request().postDataJSON().op !== "reserve") return r.continue();
          attempts.push(r.request().postDataJSON().key);
          if (attempts.length === 1)
            return r.fulfill({
              status: 503,
              contentType: "text/plain",
              body: "Temporariamente indisponível",
            });
          return r.continue();
        });
      if (!mobile)
        await p.route("**/api/pedidos", async (r) => {
          if (r.request().postDataJSON().op !== "reserve") return r.continue();
          const result = await r.fetch();
          assert.equal(result.status(), 200);
          await r.abort("failed");
        });
      await next.click();
      if (!mobile) {
        await p.locator(".checkoutCard [role=alert]").waitFor();
        await p.unroute("**/api/pedidos");
        await p.reload();
      }
      await p.waitForSelector(".countdown strong");
      if (mobile) {
        assert.equal(attempts.length, 2);
        assert.equal(attempts[0], attempts[1]);
        ok("503 transitório com a mesma chave");
      }
      const code = await p.innerText(".orderRef");
      const left = await p.innerText(".countdown strong");
      await shot("pendente");
      assert.ok(
        (await p.context().cookies()).some(
          (c) => c.name === "sortiva_order" && c.httpOnly,
        ),
      );
      assert.ok(
        !(await p.evaluate(() => JSON.stringify(localStorage))).includes(
          buyer.cpf,
        ),
      );
      await p.waitForTimeout(1500);
      await p.addInitScript(() => {
        const now = Date.now;
        Date.now = () => now() - 86400000;
      });
      await p.reload();
      assert.equal(await p.innerText(".orderRef"), code);
      assert.ok((await p.innerText(".countdown strong")) < left);
      ok(mode + " recuperação, relógio alterado, sessão e privacidade");
      if (pix) {
        await p.waitForSelector(".payPix img");
        assert.ok(
          (await p.locator(".payPix img").getAttribute("src")).startsWith(
            "data:image/",
          ),
        );
        await click(p, "Copiar código Pix");
        await p
          .locator(".payPix [role=status]")
          .filter({ hasText: /copiado|Selecione/ })
          .waitFor();
        await shot("pix");
        db.prepare(
          "UPDATE pix_mock SET status='RECEIVED',paid=? WHERE ref=(SELECT orderId FROM order_details WHERE code=?)",
        ).run(Date.now(), code);
        db.prepare(
          "UPDATE pix_control SET due=0 WHERE orderId=(SELECT orderId FROM order_details WHERE code=?)",
        ).run(code);
        await maintenance();
        await p.waitForSelector(".receipt");
        await shot("confirmado");
        await p.reload();
        await p.waitForSelector(".receipt");
        assert.equal(await p.innerText(".orderRef"), code);
        ok(mode + " QR, cópia e confirmação automática");
      }
      if (!mobile) {
        const a = await browser.newPage({
          viewport: { width: 1500, height: 1050 },
        });
        watch(a);
        await a.goto(url);
        await a.locator(".empty,article").first().waitFor();
        await click(a, "Área do admin");
        await a.fill("input[type=password]", pwd);
        await click(a, "Entrar");
        await a.locator("#drawMenu").click();
        await click(a, "Numerados");
        await a
          .locator("main")
          .getByText("Pedidos", { exact: true })
          .first()
          .click();
        await a.fill("input[type=search]", code);
        await a.getByText(code, { exact: false }).first().waitFor();
        await a.waitForTimeout(500);
        await a.screenshot({ path: dir + "/pedidos.png", fullPage: true });
        await click(a, "Detalhes");
        if (pix) {
          await a.waitForSelector(".pixHistory");
          await a.screenshot({ path: dir + "/financeiro.png", fullPage: true });
          await click(a, "Consultar pagamento");
          ok("painel financeiro autenticado");
        } else {
          await click(a, "Cancelar reserva");
          await a.getByText("Cancelado", { exact: false }).first().waitFor();
          await p.bringToFront();
          await p
            .getByText("Cancelado", { exact: true })
            .waitFor({ timeout: 18000 });
          ok(
            "painel autenticado, pesquisa, detalhes e cancelamento sincronizado",
          );
        }
      } else if (!pix) {
        await click(p, "Cancelar reserva");
        await p.waitForSelector("#ticket-2");
        ok("cancelamento pelo comprador");
      }
      assert.equal(
        db
          .prepare("SELECT count(*) n FROM numbered_tickets WHERE drawId='ui'")
          .get().n,
        pix ? (mobile ? 2 : 1) : 0,
      );
      assert.deepEqual(
        errors,
        mobile
          ? [
              "Failed to load resource: the server responded with a status of 503 (Service Unavailable)",
            ]
          : [],
      );
      ok(mode + " console sem erros inesperados e liberação");
    } catch (e) {
      console.log(errors, (await p.innerText("body")).slice(-450));
      await p.screenshot({ path: dir + "/erro.png" });
      throw e;
    } finally {
      await browser.close();
    }
  }
}
