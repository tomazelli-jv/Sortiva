import { createServer } from "node:http";
import { Miniflare, Log, LogLevel } from "miniflare";
import { readFileSync, appendFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
export async function serve91(state, vars, port = 0) {
  const root = resolve("dist/server"),
    cfg = JSON.parse(readFileSync(root + "/wrangler.json", "utf8"));
  if (
    !state.startsWith("outputs/") ||
    state.includes("..") ||
    cfg.d1_databases[0].database_id !== "00000000-0000-4000-8000-000000000000"
  )
    throw Error("Somente D1 de teste");
  const instance = crypto.randomUUID();
  globalThis.qaInstance = instance;
  const event = (kind, info = {}) => {
    if (process.env.QA_TRACE)
      appendFileSync(
        process.env.QA_TRACE,
        JSON.stringify({ instance, kind, at: Date.now(), ...info }) + "\n",
      );
  };
  event("starting");
  let log = "";
  class LocalLog extends Log {
    logWithLevel(level, msg) {
      log += String(msg).slice(0, 300) + "\n";
    }
  }
  const modules = [
    cfg.main,
    ...readdirSync(root, { recursive: true }).filter(
      (f) => f !== cfg.main && f.endsWith(".js") && !f.startsWith("."),
    ),
  ].map((f) => ({ type: "ESModule", path: resolve(root, f) }));
  const mf = new Miniflare({
    host: "127.0.0.1",
    port: 0,
    modulesRoot: root,
    modules,
    compatibilityDate: cfg.compatibility_date,
    compatibilityFlags: cfg.compatibility_flags,
    bindings: vars,
    d1Databases: { DB: cfg.d1_databases[0].database_id },
    d1Persist: resolve(state, "v3/d1"),
    assets: {
      routerConfig: { has_user_worker: true },
      directory: resolve(root, cfg.assets.directory),
    },
    log: new LocalLog(LogLevel.WARN),
  });
  // Loopback only. Keep the outer HTTP connections independent from workerd.
  // Requests wait before dispatch, without replaying mutations or changing their bodies.
  const waiting = [];
  let active = 0,
    peak = 0;
  const front = createServer(async (req, res) => {
    const started = Date.now();
    if (active >= 16) await new Promise((resolve) => waiting.push(resolve));
    else active++;
    peak = Math.max(peak, active);
    try {
      if (req.destroyed) return;
      const headers = { ...req.headers };
      for (const k of [
        "connection",
        "transfer-encoding",
        "host",
        "content-length",
        "accept-encoding",
        "cf-connecting-ip",
      ])
        delete headers[k];
      headers["accept-encoding"] = "identity";
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 13000000) {
          res.writeHead(413);
          res.end();
          return;
        }
        chunks.push(chunk);
      }
      const origin = "http://127.0.0.1:5293";
      const localBuyer = req.url === "/api/pedidos/__local/marina" &&
        front.address().port === 5293 && req.headers.host === "127.0.0.1:5293" &&
        state === "outputs/qa9-091/state" && vars.OTP_PROVIDER === "demo" &&
        vars.SORTIVA_STAGE === "homologacao" && vars.LOCAL_PIX === "isolated-demo" &&
        vars.PAYMENT_PROVIDER === "mock" && vars.PAYMENT_ENVIRONMENT === "local" &&
        headers["x-sortiva"] === "buyer" && headers["sec-fetch-site"] === "same-origin";
      if (localBuyer && req.method === "GET") {
        res.writeHead(204, { "cache-control": "no-store" });
        res.end();
        return;
      }
      async function loginMarina() {
        const { buyer, demoDb, readCode } = await import("./buyer-demo.mjs");
        const post = (body) => mf.dispatchFetch(origin + "/api/pedidos/area", {
          method: "POST", headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const challenge = await post({ op: "request", cpf: buyer.cpf, phone: buyer.phone });
        if (!challenge.ok) return challenge;
        const { request } = await challenge.json();
        if (!request) throw Error("Solicitação de demonstração ausente");
        const { db, secret } = demoDb();
        try {
          const otp = readCode(db, secret, request);
          if (!otp) throw Error("Código simulado indisponível");
          return post({ op: "confirm", request, otp });
        } finally {
          db.close();
        }
      }
      const r = localBuyer && req.method === "POST" && headers.origin === origin
        ? await loginMarina()
        : await mf.dispatchFetch(
        "http://127.0.0.1:" + front.address().port + req.url,
        {
          method: req.method,
          headers,
          ...(bytes ? { body: Buffer.concat(chunks) } : {}),
        },
      );
      const data = Buffer.from(await r.arrayBuffer());
      r.headers.forEach((v, k) => {
        if (
          ![
            "connection",
            "transfer-encoding",
            "content-length",
            "content-encoding",
            "set-cookie",
          ].includes(k)
        )
          res.setHeader(k, v);
      });
      const cookies = r.headers.getSetCookie();
      if (cookies.length) res.setHeader("set-cookie", cookies);
      res.setHeader("x-local-instance", instance);
      res.writeHead(r.status);
      res.end(data);
      if (r.status >= 500)
        event("error", {
          trace: r.headers.get("x-request-id"),
          status: r.status,
          ms: Date.now() - started,
        });
    } catch (e) {
      event("transport", { cause: e.name });
      res.writeHead(502);
      res.end();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  });
  try {
    await mf.ready;
    front.keepAliveTimeout = 180000;
    await new Promise((yes, no) =>
      front.once("error", no).listen(port, "127.0.0.1", yes),
    );
    const url = "http://127.0.0.1:" + front.address().port;
    const r = await fetch(url + "/api", { signal: AbortSignal.timeout(15000) });
    if (
      !r.ok ||
      !r.headers.get("x-request-id") ||
      !Array.isArray((await r.json()).results)
    )
      throw Error("Falha de prontidão " + r.status);
    event("ready", { port: Number(new URL(url).port) });
    return {
      url,
      get log() {
        return log;
      },
      async stop() {
        event("stopping", { peak });
        front.close();
        front.closeAllConnections();
        await mf.dispose();
        event("stopped");
      },
    };
  } catch (e) {
    front.close();
    await mf.dispose();
    throw e;
  }
}
