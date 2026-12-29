import assert from "node:assert/strict";
import { empty } from "../app/numbered.ts";
export async function auditNumbered({
  post,
  browser,
  observe,
  signIn,
  click,
  dir,
  pass,
  get,
}) {
  const api = async (op, fields = {}, expected = 200) => {
    const res = await post("numbered", { op, ...fields });
    const data = await res.json();
    assert.equal(res.status, expected, data.error);
    return data;
  };
  const config = {
    ...empty,
    title: "Edição de dezembro",
    description: "Teste em ambiente isolado",
    prize: "Câmera",
    price: 500,
    opens: "2020-01-01T12:00",
    closes: "2098-12-01T16:00",
    scheduled: "2098-12-02T10:00",
    rules: "Uma participação por número.",
  };
  assert.equal((await post("numbered", { op: "list" }, "invalid")).status, 403);
  await api("publish", { config: { ...config, price: -5 } }, 400);
  await api("publish", { config: { ...config, opens: config.closes } }, 400);
  await api("publish", { config: { ...config, count: 1000001 } }, 400);
  pass("permissões, preço, datas e limites no servidor");
  const p = await browser.newPage({
    viewport: { width: 1440, height: 1024 },
    locale: "pt-BR",
  });
  observe(p);
  p.on("dialog", (dialog) => dialog.accept());
  await signIn(p);
  await click(p, "Criar sorteio");
  await click(p, "Por números");
  const fill = (key, v) =>
    p.locator('.wizard [name="' + key + '"]').fill(String(v));
  const next = () => click(p, "Avançar");
  await next();
  await p.locator(".wizard [role=alert]").waitFor();
  await fill("title", config.title);
  await click(p, "Salvar rascunho");
  await p.getByText("Rascunho", { exact: true }).waitFor();
  const draft = (await api("list")).items[0];
  assert.equal(draft.state, "draft");
  const root = new URL(p.url()).origin;
  const publicURL = root + "/api/publico/" + draft.slug;
  assert.equal((await fetch(publicURL)).status, 404);
  await click(p, "Pré-visualizar");
  await p.getByText(/Pré-visualização privada/).waitFor();
  await click(p, "Voltar à lista");
  pass("rascunho protegido e pré-visualização administrativa");
  await p.locator("td select").selectOption("edit");
  await fill("description", config.description);
  const image = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 720;
    c.height = 400;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 720, 400);
    grad.addColorStop(0, "#642ad2");
    grad.addColorStop(1, "#1f1435");
    g.fillStyle = grad;
    g.fillRect(0, 0, 720, 400);
    g.font = "bold 65px Arial";
    g.fillStyle = "#fff";
    g.fillText("Sortiva", 56, 212);
    return c.toDataURL("image/png").split(",")[1];
  });
  const upload = async () => {
    await p.locator("input[type=file]").setInputFiles({
      name: "teste.png",
      mimeType: "image/png",
      buffer: Buffer.from(image, "base64"),
    });
    await p.locator(".photos img").first().waitFor();
  };
  await upload();
  await next();
  await fill("prize", config.prize);
  await fill("prizeDescription", "Câmera digital com lente");
  await upload();
  await next();
  await fill("price", "500");
  await p
    .locator(".projection strong")
    .getByText(/5\.000,00/)
    .waitFor();
  await click(p, "Voltar");
  assert.equal(await p.inputValue("[name=prize]"), config.prize);
  await next();
  await p.screenshot({ path: dir + "/valores.png", fullPage: true });
  await next();
  for (const k of ["opens", "closes", "scheduled", "rules"])
    await fill(k, config[k]);
  await next();
  await p.screenshot({ path: dir + "/revisao.png", fullPage: true });
  await click(p, "Confirmar sorteio");
  await p.getByText("Aberto", { exact: true }).waitFor();
  const current = (await api("view", { id: draft.id })).item;
  assert.equal(current.config.images.length, 1);
  assert.equal(current.potential, 500000);
  assert.equal(current.confirmed, 0);
  pass(
    "cadastro completo, imagens, máscara, rascunho, edição, navegação e revisão",
  );
  const id = current.id;
  assert.equal(current.slug, draft.slug);
  const publicData = await (await fetch(publicURL)).json();
  assert.equal(publicData.price, 500);
  assert.ok(
    !("id" in publicData) &&
      !("config" in publicData) &&
      !("participant" in publicData),
  );
  const published = await fetch(root + "/sorteio/" + draft.slug);
  const html = await published.text();
  assert.ok(html.includes("og:image") && !html.includes(current.id));
  pass("URL estável, acesso público, metadados e privacidade");
  await api("pause", { id, version: 1 }, 409);
  const race = await Promise.all(
    [1, 2].map(() => post("numbered", { op: "pause", id, version: 2 })),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  await api("resume", { id, version: 3 });
  await api("delete", { id, version: 4 }, 409);
  pass("pausa concorrente, retomada e exclusão bloqueada");
  const copy = await api("duplicate", { id, version: 4 });
  assert.equal((await api("view", copy)).item.state, "draft");
  await api("delete", { id: copy.id, version: 1 });
  await api("view", copy, 409);
  pass("duplicação e exclusão de rascunho");
  for (const count of [100, 1000, 10000, 100000]) {
    const data = await api("publish", {
      config: {
        ...config,
        count,
        title: "Série " + count,
        opens: "2098-01-01T00:00",
        potential: 10,
      },
    });
    const saved = (await api("view", data)).item;
    assert.equal(saved.potential, count * 500);
    assert.equal(saved.state, "scheduled");
    assert.equal(
      (await api("numbers", { id: data.id, page: count / 50 - 1 })).numbers.at(
        -1,
      ).label,
      String(count - 1),
    );
  }
  pass("4 volumes de números, paginação, agendamento e projeção recalculada");
  await click(p, "Atualizar");
  await p.getByText("Série 100000", { exact: true }).waitFor();
  await p.screenshot({ path: dir + "/desktop.png", fullPage: true });
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "pt-BR",
  });
  observe(mobile);
  await signIn(mobile);
  await click(mobile, "Numerados");
  await mobile.locator("tbody").waitFor();
  assert.ok(
    await mobile.evaluate(() => document.body.scrollWidth <= innerWidth),
  );
  await mobile.screenshot({ path: dir + "/mobile.png", fullPage: true });
  await mobile.getByRole("button", { name: "Visualizar" }).first().click();
  await mobile.locator(".numberGrid span").first().waitFor();
  assert.equal(await mobile.locator(".numberGrid span").count(), 50);
  await mobile.getByRole("button", { name: "Próxima página" }).click();
  await mobile.getByText("00050", { exact: true }).waitFor();
  await mobile.screenshot({ path: dir + "/numeros.png", fullPage: true });
  await click(mobile, "Voltar à lista");
  await click(mobile, "Novo numerado");
  await mobile.screenshot({
    path: dir + "/cadastro-mobile.png",
    fullPage: true,
  });
  assert.ok(
    await mobile.evaluate(() => document.body.scrollWidth <= innerWidth),
  );
  pass("desktop e mobile, cards, detalhes e segunda página");
  await api("close", { id, version: 4 });
  await api("resume", { id, version: 5 }, 409);
  await api("start", { id, version: 5 }, 409);
  await api("cancel", { id, version: 5 });
  assert.equal((await api("view", { id })).item.state, "cancelled");
  await api("delete", { id, version: 6 }, 409);
  assert.equal((await get()).results.length, 0);
  pass("encerramento, cancelamento, preservação e isolamento da API pública");
}
