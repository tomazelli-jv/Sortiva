import {
  allowed,
  actions,
  formatNumber,
  parseConfig,
  sequence,
  status,
  timestamp,
  validate,
  type Config,
  type RecordView,
  type Action,
} from "../numbered";

type Row = {
  slug: string;
  id: string;
  config: string;
  version: number;
  status: string;
  ends: number;
  winner: number;
  participant: string;
  sold: number;
  reserved: number;
  blocked: number;
  locked: number;
  impediment: number;
};
const columns = `id,status,ends,version,winner,participant,
 iif(d.status in ('closed','paused','published'),exists(select 1 from draw_issues where drawId=d.id),0) impediment,(SELECT slug FROM numbered_links WHERE drawId=d.id) slug,
 (SELECT count(*) FROM numbered_tickets WHERE drawId=d.id AND state='sold') sold,
 (SELECT count(*) FROM numbered_tickets WHERE drawId=d.id AND state='reserved' AND expires>?1) reserved,
 (SELECT count(*) FROM numbered_tickets WHERE drawId=d.id AND state='blocked') blocked,
 (EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=d.id) OR EXISTS(SELECT 1 FROM numbered_orders WHERE drawId=d.id)) locked`;
function view(row: Row, now: number): RecordView {
  const c = JSON.parse(row.config) as Config;
  const state = status(row.status, c, row.ends, now);
  return {
    id: row.id,
    slug: row.slug,
    version: row.version,
    config: c,
    state,
    locked: !!row.locked,
    impediment:
      !!row.impediment ||
      (!!c.requireFull && row.sold !== c.count - row.blocked),
    sold: row.sold,
    blocked: row.blocked,
    reserved: row.reserved,
    available: c.count - row.sold - row.reserved - row.blocked,
    confirmed: c.price * row.sold,
    potential: c.price * c.count,
    result: state === "finished" ? formatNumber(c, row.winner) : undefined,
  };
}
const send = (data: unknown, code = 200) =>
  Response.json(data, {
    status: code,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (
  error = "O sorteio mudou. Atualize a lista e tente novamente.",
  code = 409,
) => send({ error }, code);
export async function numbered(db: D1Database, b: Record<string, unknown>) {
  const now = Date.now(),
    op = String(b.op),
    id = typeof b.id === "string" ? b.id : "";
  const page = Number(b.page ?? 0);
  if (!Number.isSafeInteger(page) || page < 0 || page > 1000000)
    return fail("Página inválida.", 400);
  if (op === "list") {
    const { results } = await db
      .prepare(
        `SELECT ${columns},json_remove(config,'$.images') config FROM numbered_draws d ORDER BY updated DESC,id LIMIT 6 OFFSET ?2`,
      )
      .bind(now, page * 6)
      .all<Row>();
    const count = await db
      .prepare("SELECT count(*) AS n FROM numbered_draws")
      .first<number>("n");
    return send({ items: results.map((row) => view(row, now)), count });
  }
  const row = id
    ? await db
        .prepare(`SELECT ${columns},config FROM numbered_draws d WHERE id=?2`)
        .bind(now, id)
        .first<Row>()
    : null;
  if (id && !row) return fail();
  const item = row ? view(row, now) : null;
  if (op === "view" && item) return send({ item });
  if (op === "numbers" && item) {
    const values = sequence(item.config, page);
    const { results } = await db
      .prepare(
        "SELECT number,state,expires FROM numbered_tickets WHERE drawId=? AND number BETWEEN ? AND ?",
      )
      .bind(id, Number(values[0] ?? 0), Number(values.at(-1) ?? 0))
      .all<{ number: number; state: string; expires: number }>();
    return send({
      numbers: values.map((label) => {
        const t = results.find((r) => r.number === Number(label));
        return {
          label,
          state:
            !t || (t.state === "reserved" && t.expires <= now)
              ? "available"
              : t.state,
        };
      }),
    });
  }
  if (row && row.version !== b.version) return fail();
  if (await db.prepare("SELECT 1 FROM draws WHERE ends>?").bind(now).first())
    return fail("Aguarde o sorteio em andamento.");
  if (op === "save" || op === "publish" || op === "duplicate") {
    if (
      item &&
      op !== "duplicate" &&
      (!allowed[item.state].includes("edit") ||
        item.locked ||
        (op === "save" && item.state !== "draft"))
    )
      return fail("Esta configuração está protegida.");
    if (
      op === "duplicate" &&
      (!item || !allowed[item.state].includes("duplicate"))
    )
      return fail();
    const c =
      op === "duplicate" && item
        ? {
            ...item.config,
            title: ("Cópia · " + item.config.title).slice(0, 80),
            opens: "",
            closes: "",
            scheduled: "",
          }
        : parseConfig(b.config);
    if (!c) return fail("Configuração inválida.", 400);
    const error = validate(c, -1, op !== "publish");
    if (error) return fail(error, 400);
    if (op === "publish" && timestamp(c.closes) <= now)
      return fail("O encerramento precisa estar no futuro.", 400);
    if (
      item &&
      op !== "duplicate" &&
      ["open", "paused"].includes(item.state) &&
      c.opens !== item.config.opens
    )
      return fail("A abertura já foi definida.", 400);
    const next =
      op === "publish"
        ? item?.state === "paused"
          ? "paused"
          : "published"
        : "draft";
    const data = JSON.stringify(c);
    if (!item || op === "duplicate") {
      const newId = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO numbered_draws(id,config,status,version,updated,action) VALUES(?,?,?,1,?,?)",
        )
        .bind(
          newId,
          JSON.stringify({
            ...c,
            publicName:
              c.title
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "") || "sorteio",
          }),
          next,
          now,
          op,
        )
        .run();
      return send({ id: newId });
    }
    const result = await db
      .prepare(
        "UPDATE numbered_draws SET config=?,status=?,updated=?,version=version+1,action=? WHERE id=? AND version=? AND NOT EXISTS(SELECT 1 FROM numbered_orders WHERE drawId=?) AND NOT EXISTS(SELECT 1 FROM numbered_tickets WHERE drawId=?)",
      )
      .bind(data, next, now, op, id, item.version, id, id)
      .run();
    return result.meta.changes ? send({ id }) : fail();
  }
  if (
    !item ||
    !Object.hasOwn(actions, op) ||
    !allowed[item.state].includes(op as Action)
  )
    return fail("Transição indisponível.");
  if (op === "delete") {
    const result = await db
      .prepare(
        "DELETE FROM numbered_draws WHERE id=? AND version=? AND status='draft'",
      )
      .bind(id, item.version)
      .run();
    return result.meta.changes ? send({}) : fail();
  }
  if (op === "start") return fail("Use a conferência de participações.");
  const next = (
    {
      pause: "paused",
      resume: "published",
      close: "closed",
      cancel: "cancelled",
    } as Record<string, string>
  )[op];
  if (!next) return fail();
  const result = await db
    .prepare(
      "UPDATE numbered_draws SET status=?,updated=?,version=version+1,action=? WHERE id=? AND version=?",
    )
    .bind(next, now, op, id, item.version)
    .run();
  return result.meta.changes ? send({ id }) : fail();
}
