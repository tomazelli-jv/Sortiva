import { digest, duration, revealLead, seal } from "./spin";
import { response } from "./orders";
import { formatNumber, status, type Config } from "./numbered";
type Campaign = {
  id: string;
  slug: string;
  config: string;
  status: string;
  updated: number;
  ends: number;
  cover: number;
};
type Run = {
  id: string;
  total: number;
  rules: string;
  closed: number;
  frozen: number;
};
export type Official = {
  ref: string;
  drawId: string;
  total: number;
  closed: number;
  frozen: number;
  selected: number;
  ends: number;
  hash: string;
  nonce: string;
  commitment: string;
  idx: number;
  number: number;
  label: string;
  revealed: number | null;
  published: number | null;
  actor: string;
  engine: string;
  people: number;
};
const fail = (error: string, code = 409) => response({ error }, code);
const log = (db: D1Database, id: string, action: string) =>
  db
    .prepare(
      "INSERT INTO draw_events(drawId,action,at,actor) VALUES(?,?,?,'admin')",
    )
    .bind(id, action, Date.now())
    .run();
const findRun = (db: D1Database, id: string) =>
  db.prepare("select * from draw_runs where drawId=?").bind(id).first<Run>();
const official = (db: D1Database, id: string) =>
  db
    .prepare(
      "select ref,drawId,total,closed,frozen,selected,ends,hash,nonce,commitment,idx,number,label,revealed,published,actor,engine,(select count(distinct buyer) from draw_entries where run=ref) people from draw_official where drawId=?",
    )
    .bind(id)
    .first<Official>();
export function uniform(n: number) {
  if (!Number.isSafeInteger(n) || n < 1 || n > 100000) throw Error("volume");
  let x;
  do {
    x = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (x >= 2 ** 32 - (2 ** 32 % n));
  return x % n;
}
async function decide(db: D1Database, r: Run) {
  const parts: string[] = [];
  for (let i = 0; i < r.total; i += 2500) {
    const block = await db
      .prepare(
        "select idx,number,orderId,buyer,label,paid from draw_entries where run=? and idx>=? and idx<? order by idx",
      )
      .bind(r.id, i, i + 2500)
      .all();
    if (block.results.length !== Math.min(2500, r.total - i))
      throw Error("snapshot");
    parts.push(
      await digest(
        JSON.stringify(
          block.results.map((x) => [
            x.idx,
            x.number,
            x.orderId,
            x.buyer,
            x.label,
            x.paid,
          ]),
        ),
      ),
    );
  }
  const hash = await digest(
    JSON.stringify([r.id, r.rules, r.closed, r.total, parts]),
  );
  const idx = uniform(r.total),
    number = await db
      .prepare("select number from draw_entries where run=? and idx=?")
      .bind(r.id, idx)
      .first<number>("number");
  if (number == null) throw Error("ticket");
  const now = Date.now(),
    ends = now + 3500 + duration,
    nonce = crypto.randomUUID() + crypto.randomUUID();
  const commitment = await seal(r.id, ends, hash, String(number), nonce);
  await db
    .prepare(
      "insert into draw_results values(?,?,?,?,?,?,?) on conflict(run) do nothing",
    )
    .bind(r.id, idx, now, ends, hash, nonce, commitment)
    .run();
}
async function checks(db: D1Database, id: string, rule: string) {
  const data = await db
    .prepare(
      `select
 (select count(*) from numbered_tickets where drawId=?1 and state='sold') sold,
 (select count(*) from numbered_tickets where drawId=?1 and state='reserved') reserved,
 (select count(*) from numbered_tickets where drawId=?1 and state='blocked') blocked,
 (select count(*) from numbered_orders where drawId=?1 and status='pending') pending,
 (select count(*) from draw_issues where drawId=?1) issues,
 (select count(*) from numbered_tickets t join numbered_orders o on o.id=t.orderId where t.drawId=?1 and t.state='sold' and o.status='refunded') refunded,
 (select count(*) from draw_paid where drawId=?1 and ruleVersion!=?2) outdated,
 (select coalesce(sum(quantity),0) from draw_paid where drawId=?1) expected,
 (select coalesce(sum(amount),0) from numbered_orders where drawId=?1 and paid is not null) gross,
 (select count(distinct buyer) from draw_paid where drawId=?1 and ruleVersion=?2) people,
 count(*) total,count(distinct number) distinctNumbers from draw_eligible where drawId=?1 and ruleVersion=?2`,
    )
    .bind(id, rule)
    .first<Record<string, number>>();
  if (!data) throw Error("empty");
  return data;
}
export async function drawEngine(db: D1Database, b: Record<string, string>) {
  const { id, op } = b,
    now = Date.now();
  if (!id || typeof id !== "string" || id.length > 100)
    return fail("Sorteio inválido.", 400);
  const d = await db
    .prepare(
      "select id,status,ends,updated,slug,length(json_extract(config,'$.cover')) cover,json_remove(config,'$.cover','$.images') config from numbered_draws join numbered_links on drawId=id where id=?",
    )
    .bind(id)
    .first<Campaign>();
  if (!d) return fail("Sorteio não encontrado.", 404);
  const c = JSON.parse(d.config) as Config,
    rule = await digest(c.rules),
    state = status(d.status, c, d.ends, now);
  let run = await findRun(db, id),
    result = run ? await official(db, id) : null;
  const meta = {
    title: c.title,
    prize: c.prize,
    description: c.prizeDescription || c.description,
    scheduled: c.scheduled,
    count: c.count,
    first: c.first,
    slug: d.slug,
    state,
    cover: d.cover ? "/api/publico/" + d.slug + "?imagem=0" : "",
  };
  if (op === "start") {
    if (Object.keys(b).some((k) => !["action", "id", "op"].includes(k)))
      return fail("A apuração não aceita parâmetros de seleção.", 400);
    await log(db, id, "attempt");
    if (!run) {
      if (state !== "closed") {
        await log(db, id, "blocked");
        return fail("Encerre as vendas primeiro.");
      }
      if (d.status !== "closed")
        await db
          .prepare(
            "update numbered_draws set status='closed',version=version+1,action='close',updated=? where id=? and status in ('published','paused') and updated=?",
          )
          .bind(now, id, d.updated)
          .run();
      const stats = await checks(db, id, rule);
      try {
        if (
          !stats.total ||
          stats.total > 100000 ||
          (c.requireFull && stats.total !== c.count - stats.blocked) ||
          stats.issues ||
          stats.reserved ||
          stats.outdated ||
          stats.expected !== stats.total ||
          stats.total !== stats.distinctNumbers
        )
          throw Error();
        await db
          .prepare(
            "insert into draw_runs select ?,id,updated,?,?,?,'admin','sortiva-n1' from numbered_draws where id=? and status='closed' and updated=?",
          )
          .bind(
            crypto.randomUUID(),
            Date.now(),
            stats.total,
            rule,
            id,
            d.status === "closed" ? d.updated : now,
          )
          .run();
      } catch {
        if (!(await findRun(db, id))) {
          await log(db, id, "blocked");
          return fail(
            "Há pendências financeiras, divergência nas participações ou outra apuração ativa. Confira os pedidos.",
          );
        }
      }
      run = await findRun(db, id);
      if (!run) return fail("Cadastro alterado. Atualize a conferência.");
    }
    if (!result) {
      await decide(db, run);
      result = await official(db, id);
    }
  }
  if (op === "publish" || op === "replay" || op === "pdf") {
    if (!result || now < result.ends || !result.revealed)
      return fail("Aguarde a revelação.");
    if (op === "publish") {
      await db
        .prepare("insert or ignore into draw_marks values(?,'publish',?)")
        .bind(result.ref, now)
        .run();
      result = await official(db, id);
    }
    if (op === "replay") await log(db, id, "replay");
    if (op === "pdf") {
      await log(db, id, "report");
      const { drawPDF } = await import("./draw-report");
      return drawPDF(result!, c);
    }
  }
  if (result && Date.now() >= result.ends && !result.revealed) {
    await db
      .prepare("insert or ignore into draw_marks values(?,'reveal',?)")
      .bind(result.ref, Date.now())
      .run();
    result = await official(db, id);
  }
  if (op === "pulse" || op === "start" || op === "publish" || op === "replay") {
    if (!result) return response({ now: Date.now(), frozen: !!run });
    const t = Date.now(),
      {
        ref,
        ends,
        commitment,
        hash,
        total,
        selected,
        number,
        label,
        idx,
        nonce,
        published,
        revealed,
        people,
        closed,
      } = result;
    const n = total <= 32 ? total : 24;
    const slots =
      op === "start"
        ? (
            await db
              .prepare(
                "select idx,number,label from draw_entries where run=? and idx in (select value from json_each(?)) order by idx",
              )
              .bind(
                ref,
                JSON.stringify(
                  Array.from({ length: n }, (_, i) =>
                    Math.floor((i * total) / n),
                  ),
                ),
              )
              .all()
          ).results
        : undefined;
    return response({
      slots,
      now: t,
      ref,
      ends,
      commitment,
      hash,
      total,
      selected,
      people,
      closed,
      published,
      revealed,
      ...(t >= ends - revealLead ? { target: { number, label, idx } } : {}),
      ...(revealed ? { nonce } : {}),
    });
  }
  const source = run
      ? "draw_entries where run=?1"
      : "draw_eligible where drawId=?1 and ruleVersion=?2",
    args = run ? [run.id] : [id, rule];
  if (op === "people" || op === "csv") {
    const page = Number(b.page || 0),
      q = String(b.q || "").trim();
    if (
      !Number.isSafeInteger(page) ||
      page < 0 ||
      page > 10000 ||
      q.length > 80
    )
      return fail("Filtro inválido.", 400);
    const key = "?" + (args.length + 1),
      sort = b.sort === "name" ? "label,buyer" : "qty desc,buyer";
    const sql = `with eligible as (select buyer,number,label,mask from ${source}),groups8 as (select buyer,min(label) label,min(mask) mask,count(*) qty,group_concat(number) numbers from (select * from eligible order by number) group by buyer having ${key}='' or instr(lower(min(label)),lower(${key}))>0 or max(printf('%0${String(c.first + c.count - 1).length}d',number)=${key} or cast(number as text)=${key})) select label,mask,qty,numbers,count(*) over() n,(select count(*) from eligible) total from groups8 order by ${sort} limit ${op === "csv" ? 10001 : 10} offset ${op === "csv" ? 0 : page * 10}`;
    const rows = (
      await db
        .prepare(sql)
        .bind(...args, q)
        .all<{
          label: string;
          mask: string;
          qty: number;
          numbers: string;
          n: number;
          total: number;
        }>()
    ).results;
    if (op === "csv") {
      if (rows.length > 10000)
        return fail("Refine a busca para até 10.000 compradores.", 422);
      await log(db, id, "export");
      const csv = [
        ["Nome", "Identificação", "Quantidade", "Participação (%)", "Números"],
        ...rows.map((r) => [
          r.label,
          r.mask,
          String(r.qty),
          ((100 * r.qty) / r.total).toFixed(6).replace(".", ","),
          r.numbers
            .split(",")
            .map((x) => formatNumber(c, +x))
            .join(" "),
        ]),
      ]
        .map((r) =>
          r
            .map(
              (s) =>
                '"' +
                (/^[=+@-]/.test(s) ? "'" : "") +
                s.replaceAll('"', '""') +
                '"',
            )
            .join(";"),
        )
        .join("\r\n");
      return new Response("\ufeff" + csv, {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=participacoes.csv",
        },
      });
    }
    return response({ rows, count: rows[0]?.n || 0 });
  }
  if (op !== "prepare") return fail("Ação inválida.", 400);
  const stats = await checks(db, id, rule),
    total = run?.total ?? stats.total,
    slots = Math.min(total, total <= 32 ? 32 : 24);
  const samples = run
    ? await db
        .prepare(
          "select idx,number,label from draw_entries where run=? and idx in (select value from json_each(?)) order by idx",
        )
        .bind(
          run.id,
          JSON.stringify(
            Array.from({ length: slots }, (_, i) =>
              Math.floor((i * total) / slots),
            ),
          ),
        )
        .all()
    : await db
        .prepare(
          "select idx,number,label from (select row_number() over(order by number)-1 idx,number,label from draw_eligible where drawId=? and ruleVersion=?) where idx in (select value from json_each(?)) order by idx",
        )
        .bind(
          id,
          rule,
          JSON.stringify(
            Array.from({ length: slots }, (_, i) =>
              Math.floor((i * total) / slots),
            ),
          ),
        )
        .all();
  const checklist = [
    ["Vendas encerradas", state === "closed" || !!run],
    ["Participações verificadas", total > 0 && total <= 100000],
    [
      "Integridade dos números",
      stats.sold - stats.refunded === stats.total &&
        stats.expected === stats.total &&
        !stats.outdated,
    ],
    ...(c.requireFull
      ? [
          [
            "Todos os números comercializáveis vendidos",
            total === c.count - stats.blocked,
          ],
        ]
      : []),
    ["Sem duplicidades", stats.total === stats.distinctNumbers],
    ["Pagamentos conciliados", !stats.issues && !stats.reserved],
    ["Nenhum resultado anterior", !run],
  ];
  return response({
    meta,
    stats: { ...stats, total },
    checklist,
    slots: samples.results,
    frozen: !!run,
    decided: !!result,
    ready: checklist.every((x) => x[1]),
  });
}
