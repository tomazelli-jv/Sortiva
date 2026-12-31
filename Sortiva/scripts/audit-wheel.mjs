import { chromium } from "../outputs/qa/node_modules/playwright-core/index.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { digest, seal, revealLead } from "../app/spin.ts";
import { serve91 } from "./runtime91.mjs";

const withNumbers = process.argv.includes("--numbered");
const dir = "outputs/audit-" + Date.now();
mkdirSync(dir, { recursive: true });
const pwd = crypto.randomUUID() + crypto.randomUUID();
const cli = [
  "--import",
  "./scripts/sites-env.mjs",
  "./node_modules/wrangler/bin/wrangler.js",
];
const db = ["--local", "--persist-to", dir + "/state"];
execFileSync(process.execPath, [
  ...cli,
  "d1",
  "execute",
  "DB",
  "--config",
  "wrangler.local.json",
  ...db,
  "--file",
  "scripts/init-local.sql",
]);
const worker = await serve91(dir + "/state", {
  ADMIN_SHA256: await digest(pwd),
  ...(withNumbers
    ? { SORTIVA_STAGE: "homologacao", CHECKOUT_SECRET: crypto.randomUUID() }
    : {}),
});
const url = worker.url;
const get = async () => {
  const res = await fetch(url + "/api");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  return res.json();
};
let cookie = "";
const post = async (action, data = {}, key = pwd) => {
  const res = await fetch(url + "/api", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: key === pwd ? cookie : "",
      "x-admin-key": "Bearer " + (action === "login" ? key : "session"),
    },
    body: JSON.stringify({ action, ...data }),
  });
  if (res.ok && action === "login")
    cookie = res.headers.get("set-cookie").split(";")[0];
  return res;
};
let browser,
  passed = 0;
const errors = [],
  trace = [],
  expectedEvents = [];
const pass = (msg) => console.log("ok", ++passed, msg);
const launch = () => chromium.launch({ channel: "chrome", headless: true });
const observe = (p) => {
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const message = m.location().url + " " + m.text();
    if (
      m.location().url === url + "/api" &&
      /409 \(Conflict\)|ERR_INTERNET_DISCONNECTED|ERR_FAILED|ERR_ABORTED/.test(
        m.text(),
      )
    )
      expectedEvents.push(message);
    else errors.push(message);
  });
};
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const signIn = async (p) => {
  await p.goto(url);
  await p.locator(".empty,article").first().waitFor();
  await click(p, "Área do admin");
  await p.fill("input[type=password]", pwd);
  await click(p, "Entrar");
  await p.getByText("Sair", { exact: true }).waitFor();
  if (withNumbers) await p.locator("#drawMenu").click();
};
const names = [
  "Ana #01",
  "Ana #02",
  "Caio Torres",
  "Davi Reis",
  "Ester Nunes",
  "Felipe Lima",
  "Gabriel Alves",
  "Helena Oliveira",
  "Iara Cruz",
  "João " + "X".repeat(55),
];
const fields = {
  title: "Auditoria local",
  prize: "Vale-presente",
  names: names.join("\n"),
};
try {
  assert.deepEqual((await get()).results, []);
  assert.equal((await post("login", {}, "senha-invalida")).status, 403);
  assert.equal((await post("login")).status, 200);
  pass("autenticação local e rejeição de senha incorreta");

  if (withNumbers) {
    browser = await launch();
    const { auditNumbered } = await import("./audit-numbered.mjs");
    await auditNumbered({
      post,
      browser,
      observe,
      signIn,
      click,
      dir,
      pass,
      get,
    });
    assert.deepEqual(errors, []);
    pass("console de numerados sem erros");
  } else {
    assert.equal((await post("numbered", { op: "list" })).status, 403);
    pass("bloqueio de numerados no build sem homologação");
    for (const path of [
      "/api/publico/fone-aura-prata",
      "/api/publico/fone-aura-prata?imagem=0",
    ]) {
      assert.equal((await fetch(url + path)).status, 404);
    }
    assert.equal(
      (
        await fetch(url + "/api/publico/fone-aura-prata", {
          method: "POST",
          body: "{}",
        })
      ).status,
      404,
    );
    const blockedPage = await fetch(url + "/sorteio/fone-aura-prata");
    assert.ok(!(await blockedPage.text()).includes("Selecione seus números"));
    pass("bloqueio de página, imagens, consulta e revisão em produção");
    for (const bad of ["", "Ana", "Ana\nANA", "A\n" + "X".repeat(61)]) {
      const res = await post("create", { ...fields, names: bad });
      assert.equal(res.status, 400, (await res.text()).slice(0, 300));
    }
    pass("validação de participantes pela API");
    browser = await launch();
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    observe(p);
    await signIn(p);
    await click(p, "Criar sorteio");
    for (const [k, v] of Object.entries(fields))
      await p.fill('[name="' + k + '"]', v);
    await click(p, "Publicar sorteio");
    await p.locator("article").waitFor();
    const first = (await get()).results[0];
    assert.equal(first.entries, null);
    assert.deepEqual(
      (await (await post("view", { id: first.id })).json()).names,
      names,
    );
    pass("cadastro autenticado e consulta privada da lista");
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    observe(mobile);
    await signIn(mobile);
    await Promise.all([click(p, "Iniciar"), click(mobile, "Iniciar")]);
    await Promise.all(
      [p, mobile].map((tab) =>
        tab.locator("dialog form button").evaluate((b) => {
          b.click();
          b.click();
        }),
      ),
    );
    await Promise.all([p, mobile].map((tab) => tab.locator(".rim").waitFor()));
    const active = (await get()).results[0];
    assert.ok(
      active.commitment &&
        active.ends &&
        !active.winner &&
        !active.reveal &&
        !active.nonce,
    );
    assert.deepEqual(JSON.parse(active.entries), names);
    assert.equal(await p.locator("aside").count(), 0);
    pass("duas sessões administrativas, cliques repetidos e controles ocultos");
    for (const action of ["create", "remove", "start", "edit"])
      assert.equal(
        (await post(action, { ...fields, id: first.id })).status,
        409,
      );
    pass("bloqueio de inclusão, exclusão, edição e repetição");
    await p.screenshot({ path: dir + "/desktop-giro.png" });
    await mobile.screenshot({ path: dir + "/mobile-giro.png" });
    await mobile.setViewportSize({ width: 360, height: 740 });
    const geometry = await mobile.evaluate(async (list) => {
      const tops = new Set();
      let mismatch = 0;
      for (let i = 0; i < 55; i++) {
        await new Promise(requestAnimationFrame);
        const turns = parseFloat(
          document.querySelector("canvas").style.transform.slice(7),
        );
        const idx =
          (((Math.round(turns * list.length) * -1) % list.length) +
            list.length) %
          list.length;
        if (list[idx] !== document.querySelector(".candidate").textContent)
          mismatch++;
        tops.add(document.querySelector(".rim").getBoundingClientRect().top);
      }
      return [mismatch, tops.size];
    }, names);
    assert.deepEqual(geometry, [0, 1]);
    pass(
      "sincronização em quadros reais e estabilidade após redimensionamento",
    );
    await mobile.reload();
    await mobile.locator(".rim").waitFor();
    assert.equal((await get()).results[0].commitment, active.commitment);
    pass("recarga durante o giro");
    const broken = await browser.newPage();
    observe(broken);
    await broken.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await broken.goto(url);
    await broken.getByText(/Roleta indisponível/).waitFor();
    await mobile.context().setOffline(true);
    await mobile.getByText(/Conexão interrompida/).waitFor();
    const late = await browser.newPage();
    observe(late);
    await late.goto(url);
    await late.locator(".rim").waitFor();
    const cdp = await late.context().newCDPSession(late);
    await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
    let row;
    do {
      const data = await get();
      row = data.results[0];
      const left = row.ends - data.now;
      trace.push({ left, reveal: !!row.reveal, winner: !!row.winner });
      assert.equal(row.commitment, active.commitment);
      assert.ok(!("target" in row));
      if (left > revealLead)
        assert.ok(!row.reveal && !row.nonce && !row.winner);
      if (left > 0) assert.equal(row.winner, null);
      if (row.reveal)
        assert.equal(
          await seal(
            row.id,
            row.ends,
            await digest(row.entries),
            row.reveal,
            row.nonce,
          ),
          row.commitment,
        );
      if (!row.winner) await sleep(110);
    } while (!row.winner && Date.now() < active.ends + 7000);
    assert.ok(row.winner && !row.entries);
    assert.ok(trace.some((t) => t.reveal));
    pass(
      "inspeção da API e verificação do compromisso, primeira revelação a " +
        trace.find((t) => t.reveal).left +
        " ms",
    );
    await cdp.send("Page.setWebLifecycleState", { state: "active" });
    await mobile.context().setOffline(false);
    for (const tab of [p, mobile, late]) {
      await tab.locator(".again").waitFor();
      assert.equal(await tab.locator(".candidate").textContent(), row.winner);
      const angle = await tab
        .locator("canvas")
        .evaluate((c) => parseFloat(c.style.transform.slice(7)));
      assert.equal(
        names[
          ((-Math.round(angle * names.length) % names.length) + names.length) %
            names.length
        ],
        row.winner,
      );
    }
    pass("retorno de aba suspensa e reconexão após término");
    assert.ok(
      (await broken.locator(".stage").textContent()).includes(row.winner),
    );
    pass("resultado preservado mesmo sem Canvas");
    await sleep(2300);
    await p.screenshot({ path: dir + "/desktop-vitoria.png" });
    await mobile.screenshot({ path: dir + "/mobile-vitoria.png" });
    await click(p, "Resultados");
    assert.ok(
      (await p.locator("article strong").textContent()).includes(row.winner),
    );
    await browser.close();
    browser = await launch();
    const next = await browser.newPage();
    observe(next);
    await signIn(next);
    assert.ok(
      (await next.locator("article strong").textContent()).includes(row.winner),
    );
    pass("histórico após fechar e reabrir o navegador");
    await next.getByText("Reproduzir", { exact: true }).first().click();
    await next.waitForSelector("dialog .stage .again", { timeout: 26000 });
    assert.equal(
      await next.locator("dialog .candidate").textContent(),
      row.winner,
    );
    await next.locator("dialog .x").click();
    pass("05 reprodução administrativa preserva vencedor");
    assert.equal(
      (await post("create", { ...fields, title: "Segunda rodada" })).status,
      200,
    );
    const id = (await get()).results.find((d) => !d.ends).id;
    const race = await Promise.all(
      Array.from({ length: 8 }, () =>
        post("start", { id, winner: "forjado", target: 999 }),
      ),
    );
    assert.deepEqual(
      race.map((r) => r.status).sort(),
      [200, 409, 409, 409, 409, 409, 409, 409],
    );
    pass("oito inícios concorrentes, uma única gravação");
    await next.locator(".rim").waitFor();
    await next.route(
      "**/api",
      async (route) => {
        await sleep(6500);
        await route.continue().catch(() => {});
      },
      { times: 1 },
    );
    const timeoutSeen = next
      .getByText(/Conexão interrompida/)
      .waitFor({ timeout: 13000 });
    const session = await launch();
    const reopened = await session.newPage();
    observe(reopened);
    await reopened.goto(url);
    await reopened.locator(".rim").waitFor();
    await session.close();
    const restoredBrowser = await launch();
    const restored = await restoredBrowser.newPage();
    observe(restored);
    await restored.goto(url);
    await restored.locator(".rim").waitFor();
    pass("fechamento e reabertura do Chrome durante o giro");
    await restored.route(
      "**/api",
      async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.results.find((d) => d.id === id).entries = JSON.stringify(
          [...names].reverse(),
        );
        await route.fulfill({ response, json: data });
      },
      { times: 1 },
    );
    await restored.getByText(/Falha ao verificar/).waitFor();
    await restored.locator(".rim").waitFor();
    pass("detecção de lista adulterada e retorno à composição registrada");
    await restoredBrowser.close();
    await timeoutSeen;
    await next.locator(".again").waitFor({ timeout: 22000 });
    const final = (await get()).results;
    assert.equal(final.length, 2);
    assert.equal(final.find((d) => d.id === first.id).winner, row.winner);
    assert.equal(
      final.find((d) => d.id === id).winner,
      await next.locator(".candidate").textContent(),
    );
    pass("API lenta, recuperação, sorteio consecutivo e persistência");
    assert.deepEqual(errors, []);
    pass("console sem erros inesperados");
  }
} catch (e) {
  console.error(
    worker.log
      .split("\n")
      .filter((l) => !l.includes("│") && !l.includes("─"))
      .slice(-20)
      .join("\n")
      .replaceAll(pwd, "[redacted]"),
    errors,
  );
  throw e;
} finally {
  writeFileSync(
    dir + "/report.json",
    JSON.stringify({ passed, errors, expectedEvents, trace }, null, 2),
  );
  console.log(dir);
  await browser?.close();
  await worker.stop();
}
