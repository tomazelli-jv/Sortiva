import { DatabaseSync } from "node:sqlite";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { empty } from "../app/numbered.ts";
const dir = "outputs/public-demo",
  state = dir + "/state";
const cli = [
  "--import",
  "./scripts/sites-env.mjs",
  "./node_modules/wrangler/bin/wrangler.js",
];
const params = ["--local", "--persist-to", state];
const demoSlug = "fone-aura-prata";
function initialize() {
  mkdirSync(dir, { recursive: true });
  execFileSync(process.execPath, [
    ...cli,
    "d1",
    "execute",
    "DB",
    "--config",
    "wrangler.local.json",
    ...params,
    "--file",
    "scripts/init-local.sql",
  ]);
  const file = readdirSync(state, { recursive: true }).find(
    (f) => f.endsWith(".sqlite") && !f.includes("metadata"),
  );
  if (!file) throw Error("D1 local indisponível");
  const db = new DatabaseSync(join(state, file));
  if (
    !db.prepare("SELECT 1 FROM numbered_draws WHERE id='isolated-demo'").get()
  ) {
    const now = Date.now(),
      future = now + 30 * 86400000;
    const images = [0, 1, 2, 3].map(
      (i) =>
        "data:image/jpeg;base64," +
        readFileSync("scripts/demo-images/" + i + ".jpg").toString("base64"),
    );
    const date = (t) => new Date(t - 10800000).toISOString().slice(0, 16);
    const c = {
      ...empty,
      title: "Fone Aura Pro · Prata",
      description:
        "Som imersivo, cancelamento de ruído e até 40 horas de bateria. Escolha seus números para explorar a demonstração do Sortiva.",
      prize: "Fone Aura Pro sem fio",
      prizeDescription:
        "Acabamento em prata, almofadas macias, estojo de viagem e cabo de áudio. Imagens ilustrativas.",
      cover: images[0],
      images: images.slice(1),
      max: 150,
      price: 500,
      opens: date(now - 86400000),
      closes: date(future - 86400000),
      scheduled: date(future),
      rules:
        "Demonstração local sem valor comercial. Os números e as situações são exemplos. Não há participação real, cobrança ou entrega de prêmio.",
      instructions:
        "Confira o valor antes de confirmar. A reserva temporária começa após a identificação e a confirmação.",
    };
    db.exec("BEGIN");
    db.prepare(
      "INSERT INTO numbered_draws(id,config,status,version,updated,action) VALUES('isolated-demo',?,'published',1,?,'demo')",
    ).run(JSON.stringify(c), now);
    db.prepare(
      "UPDATE numbered_links SET slug=? WHERE drawId='isolated-demo'",
    ).run(demoSlug);
    const ticket = db.prepare(
      "INSERT INTO numbered_tickets VALUES('isolated-demo',?,?,?,?,?,?,?)",
    );
    for (let n = 0; n < 1000; n++) {
      const tag = (n * 37) % 100;
      if (tag >= 40) continue;
      if (tag >= 38) {
        ticket.run(n, "blocked", null, null, null, null, null);
        continue;
      }
      const sold = tag < 32,
        id = "fixture-" + n;
      db.prepare(
        "INSERT INTO numbered_orders VALUES(?,'isolated-demo','fixture',500,?,?,?,?)",
      ).run(
        id,
        sold ? "paid" : "pending",
        now - 1000,
        future,
        sold ? now : null,
      );
      ticket.run(
        n,
        sold ? "sold" : "reserved",
        "fixture",
        id,
        now - 1000,
        future,
        sold ? now : null,
      );
    }
    db.exec("COMMIT");
  }
  db.close();
}
if (process.argv.includes("--init")) initialize();
else {
  const hash =
    existsSync(".dev.vars") &&
    readFileSync(".dev.vars", "utf8").match(
      /^ADMIN_SHA256=([0-9a-f]{64})/m,
    )?.[1];
  if (!hash || !existsSync(state))
    throw Error("Inicialize a demonstração e configure a credencial local.");
  const secret = readFileSync(".dev.vars", "utf8").match(
    /^CHECKOUT_SECRET=([a-f0-9]{64})/m,
  )?.[1];
  if (!secret) throw Error("Configure CHECKOUT_SECRET.");
  (await import("./order-maintenance.mjs")).runMaintenance(5293);
  const worker = spawn(
    process.execPath,
    [
      ...cli,
      "dev",
      "--config",
      "dist/server/wrangler.json",
      ...params,
      "--ip",
      "127.0.0.1",
      "--port",
      "5293",
      "--inspector-port",
      "0",
      "--var",
      "SORTIVA_STAGE:homologacao",
      "--var",
      "PAYMENT_PROVIDER:mock",
      "--var",
      "PAYMENT_ENVIRONMENT:local",
      "--var",
      "LOCAL_PIX:isolated-demo",
      "--var",
      "OTP_PROVIDER:demo",
      "--var",
      "ADMIN_SHA256:" + hash,
      "--var",
      "CHECKOUT_SECRET:" + secret,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  for (const stream of [worker.stdout, worker.stderr])
    stream.on("data", (chunk) => {
      if (/Ready on|Error|ERROR/.test(chunk.toString()))
        console.log(
          chunk
            .toString()
            .replaceAll(hash, "[hidden]")
            .replaceAll(secret, "[hidden]")
            .slice(-450),
        );
    });
}
