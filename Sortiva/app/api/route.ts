import { drawEngine } from "../draw-engine";
import { authorize } from "../admin-session";
import { administration } from "../administration";
import { provider, type Settings } from "../payment-provider";
import { manageOrders, sweep } from "../orders";
import { numbered } from "./numbered";
import { duration, revealLead, validEntries, digest, seal } from "../spin";
import { env } from "cloudflare:workers";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const conflict = () =>
  reply({ error: "Sorteio indisponível ou em andamento." }, 409);

export async function GET() {
  const now = Date.now();
  const { results } = await env
    .DB!.prepare(
      `
    SELECT id,title,prize,total,ends,commitment,rosterHash,
      CASE WHEN ends>?1 THEN names END AS entries,
      CASE WHEN ends<=?1 THEN winner END AS winner,
      CASE WHEN ends<=?2 THEN nonce END AS nonce,
      CASE WHEN ends>?1 AND ends<=?2 AND commitment IS NOT NULL THEN winner END AS reveal
    FROM draws ORDER BY created DESC,id`,
    )
    .bind(now, now + revealLead)
    .all();
  return reply({ now, results });
}

export async function POST(req: Request) {
  const db = env.DB!;
  const body = (await req.json().catch(() => null)) as Record<string, string>;
  if (!body || typeof body.action !== "string")
    return reply({ error: "Solicitação inválida." }, 400);
  const { action, id } = body;
  const enabled =
    (!(env as Settings).SORTIVA_STAGE && import.meta.env.DEV) ||
    (env as { SORTIVA_STAGE?: string }).SORTIVA_STAGE === "homologacao";
  const denied = await authorize(
    req,
    db,
    action,
    env as Parameters<typeof authorize>[3],
  );
  if (denied) return denied;
  if (action === "resume") return reply({ signed: true, numbered: enabled });
  if (action === "draw") {
    const cfg = env as Settings;
    if (
      !enabled ||
      cfg.PAYMENT_ENVIRONMENT !== "local" ||
      cfg.PAYMENT_PROVIDER !== "mock" ||
      cfg.LOCAL_PIX !== "isolated-demo"
    )
      return reply({ error: "Apuração exclusiva da simulação local." }, 403);
    try {
      return await drawEngine(db, body);
    } catch (e) {
      console.error("draw", e instanceof Error ? e.name : "error");
      return reply(
        {
          error:
            "Apuração indisponível. Consulte o registro antes de continuar.",
        },
        503,
      );
    }
  }
  if (action === "admin" && enabled) {
    try {
      return await administration(
        db,
        body,
        env as Parameters<typeof administration>[2],
      );
    } catch (e) {
      console.error("admin", e instanceof Error ? e.name : "error");
      return reply({ error: "Não foi possível consultar os dados." }, 503);
    }
  }
  if (action === "numbered") {
    if (!enabled)
      return reply({ error: "Modalidade restrita à homologação." }, 403);
    try {
      if (["cancelOrder", "checkPayment", "detail"].includes(body.op))
        await db
          .prepare("insert into admin_log values(?,?)")
          .bind(Date.now(), body.op)
          .run();
      if (["orders", "detail", "cancelOrder", "checkPayment"].includes(body.op))
        return await manageOrders(
          db,
          body,
          provider(db, env as Settings, new URL(req.url).hostname),
        );
      await sweep(db);
      return await numbered(db, body);
    } catch {
      return reply(
        { error: "Não foi possível atualizar o sorteio. Tente novamente." },
        503,
      );
    }
  }
  if (action === "create") {
    const title = String(body.title || "").trim(),
      prize = String(body.prize || "").trim();
    const names = String(body.names || "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);
    if (
      !title ||
      title.length > 80 ||
      !prize ||
      prize.length > 100 ||
      !validEntries(names)
    )
      return reply(
        {
          error:
            "Informe título, prêmio e de 2 a 1.000 nomes distintos com até 60 caracteres cada.",
        },
        400,
      );
    const now = Date.now();
    const r = await db
      .prepare(
        `INSERT INTO draws(id,title,prize,names,total,created)
      SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM draws WHERE ends>?)`,
      )
      .bind(
        crypto.randomUUID(),
        title,
        prize,
        JSON.stringify(names),
        names.length,
        now,
        now,
      )
      .run();
    return r.meta.changes ? reply({}) : conflict();
  }
  if (typeof id !== "string") return conflict();
  if (action === "replay") {
    const saved = await db
      .prepare(
        "select names,winner from draws where id=? and ends<=? and winner is not null",
      )
      .bind(id, Date.now())
      .first<{ names: string; winner: string }>();
    if (!saved) return conflict();
    const names = JSON.parse(saved.names) as string[];
    return names.includes(saved.winner)
      ? reply({ names, until: Date.now() + duration })
      : conflict();
  }
  if (action === "remove") {
    const r = await db
      .prepare(
        `DELETE FROM draws WHERE id=?1 AND ends IS NULL
      AND NOT EXISTS(SELECT 1 FROM draws WHERE ends>?2)`,
      )
      .bind(id, Date.now())
      .run();
    return r.meta.changes ? reply({}) : conflict();
  }
  const row = await db
    .prepare("SELECT names FROM draws WHERE id=? AND ends IS NULL")
    .bind(id)
    .first<{ names: string }>();
  if (!row) return conflict();
  const names = JSON.parse(row.names) as string[];
  if (action === "view") return reply({ names });
  if (action !== "start" || !validEntries(names)) return conflict();
  let n;
  do {
    n = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (n >= 2 ** 32 - (2 ** 32 % names.length));
  const winner = names[n % names.length];
  const nonce = crypto.randomUUID() + crypto.randomUUID();
  const rosterHash = await digest(row.names);
  const now = Date.now(),
    ends = now + duration;
  const commitment = await seal(id, ends, rosterHash, winner, nonce);
  const r = await db
    .prepare(
      `UPDATE draws SET ends=?,winner=?,nonce=?,commitment=?,rosterHash=?
    WHERE id=? AND ends IS NULL AND names=? AND total=? AND NOT EXISTS(SELECT 1 FROM numbered_draws WHERE ends>?) AND NOT EXISTS(SELECT 1 FROM draw_runs r WHERE NOT EXISTS(SELECT 1 FROM draw_results s WHERE s.run=r.id))
    AND NOT EXISTS(SELECT 1 FROM draws WHERE ends>?)`,
    )
    .bind(
      ends,
      winner,
      nonce,
      commitment,
      rosterHash,
      id,
      row.names,
      names.length,
      now,
      now,
    )
    .run();
  return r.meta.changes ? reply({ id, ends, commitment }) : conflict();
}
