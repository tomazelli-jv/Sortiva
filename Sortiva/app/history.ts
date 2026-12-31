import { mac, response } from "./orders";
import { unseal } from "./buyer-auth";
import { status, type Config } from "./numbered";
type Identity = { participant: string; recipient: string } | null;
const invalid = () => response({ error: "Consulta inválida." }, 400);
const unavailable = () => response({ error: "Pedido indisponível." }, 404);
const situation =
  "case when f.state='review' and o.status!='refunded' then 'late' else o.status end";
const joins =
  " from buyer_history h join numbered_orders o on o.id=h.orderId join order_details x on x.orderId=h.orderId left join pix_control f on f.orderId=o.id ";
export async function history(
  db: D1Database,
  b: Record<string, unknown>,
  device: string,
  identity: Identity,
  secret: string,
) {
  const group = b.op === "group",
    page = Number(b.page ?? 0),
    q = String(b.q || "")
      .trim()
      .toLowerCase(),
    sort = b.sort === "old";
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    page > 100000 ||
    q.length > 300
  )
    return invalid();
  if (identity) {
    // Resolve older encrypted contacts once, without broadening the authorized scope.
    const pending = await db
      .prepare(
        "select h.orderId,x.contact from buyer_history h join order_details x on x.orderId=h.orderId where h.participant=? and h.recipient is null and x.contact is not null limit 40",
      )
      .bind(identity.participant)
      .all<{ orderId: string; contact: string }>();
    if (pending.results.length) {
      const updates = await Promise.all(
        pending.results.map(async (r) => {
          const phone = JSON.parse(await unseal(secret, r.contact)).phone;
          return db
            .prepare(
              "update buyer_history set recipient=? where orderId=? and recipient is null and exists(select 1 from order_details where orderId=? and contact=?)",
            )
            .bind(
              await mac(secret, "phone:" + phone),
              r.orderId,
              r.orderId,
              r.contact,
            );
        }),
      );
      await db.batch(updates);
      if (updates.length === 40) return response({ indexing: true }, 202);
    }
  }
  let scope = identity ? "h.participant=? and h.recipient=?" : "h.device=?";
  const args: (string | number)[] = identity
    ? [identity.participant, identity.recipient]
    : [device];
  if (group) {
    const ref = await db
      .prepare(
        "select o.drawId from order_details x join buyer_history h on h.orderId=x.orderId join numbered_orders o on o.id=h.orderId where x.code=? and " +
          scope,
      )
      .bind(String(b.code), ...args)
      .first<string>("drawId");
    if (!ref) return unavailable();
    scope += " and o.drawId=?";
    args.push(ref);
  }
  const tests: string[] = [],
    params: (string | number)[] = [];
  if (b.filter === "done")
    tests.push(situation + " in ('expired','cancelled','refunded')");
  else if (b.filter) {
    tests.push(situation + "=?");
    params.push(String(b.filter));
  }
  for (const key of ["from", "to"] as const)
    if (b[key]) {
      const date = String(b[key]),
        t = Date.parse(date + "T00:00:00-03:00");
      if (
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(t) ||
        new Date(t).toISOString().slice(0, 10) !== date
      )
        return invalid();
      tests.push(key === "from" ? "h.created>=?" : "h.created<?");
      params.push(t + (key === "to" ? 86400000 : 0));
    }
  if (q) {
    const title = Array.from("ÁÀÂÃÉÊÍÓÔÕÚÜÇ").reduce(
      (expr, c) =>
        "replace(" + expr + ",'" + c + "','" + c.toLowerCase() + "')",
      "lower(json_extract(config,'$.title'))",
    );
    tests.push(
      "(instr(lower(h.code),?)>0 or o.drawId in(select id from numbered_draws where instr(" +
        title +
        ",?)>0))",
    );
    params.push(q, q);
  }
  const criteria = tests.length ? tests.join(" and ") : "1";
  const now = Date.now();
  const stats = await db
    .prepare(
      `with per_draw as (select o.drawId,count(*) n,sum(x.quantity) filter(where ${situation}='paid') qty,count(*) filter(where ${situation}='paid') paid,count(*) filter(where ${situation}='pending') pending,count(*) filter(where ${criteria}) matching from buyer_history h join numbered_orders o on o.id=h.orderId join order_details x on x.orderId=h.orderId left join pix_control f on f.orderId=o.id where ${scope} group by o.drawId)
 select coalesce(sum(g.n),0) total,coalesce(sum(g.paid),0) paid,coalesce(sum(g.qty),0) quant,coalesce(sum(g.pending),0) pending,coalesce(sum(g.matching),0) matches,
 count(*) filter(where g.paid>0 and d.status not in ('cancelled','finished') and not (d.status='drawing' and coalesce(d.ends,0)<=?)) active,
 count(*) filter(where g.paid>0 and pub.published is not null) results,
 count(*) filter(where pub.published is not null and exists(select 1 ${joins} where h.orderId=pub.orderId and ${scope} and ${situation}='paid')) won
 from per_draw g join numbered_draws d on d.id=g.drawId left join draw_official pub on pub.drawId=g.drawId and pub.published is not null`,
    )
    .bind(...params, ...args, now, ...args)
    .first<Record<string, number>>();
  if (!stats) return unavailable();
  if (!identity && !stats.total) return response({ login: true });
  const count = stats.matches,
    size = group ? 12 : 6,
    current = Math.min(page, Math.max(0, Math.ceil(count / size) - 1));
  const cursor = b.cursor as
    { created: number; code: string; back?: boolean } | undefined;
  if (
    cursor &&
    (!Number.isSafeInteger(cursor.created) ||
      typeof cursor.code !== "string" ||
      !/^SV-[A-F0-9]{16}$/.test(cursor.code))
  )
    return invalid();
  const asc = sort !== !!cursor?.back,
    dir = asc ? "asc" : "desc";
  const edge = cursor
    ? " and (h.created,h.code) " + (asc ? ">" : "<") + " (?,?)"
    : "";
  const rows = await db
    .prepare(
      `select h.created,h.code,o.amount,o.drawId,x.quantity,${situation} status${group ? ",case when x.quantity<=120 and " + situation + "='paid' then x.numbers end nums" : ""} ${joins} where ${scope} and ${criteria}${edge} order by h.created ${dir},h.code ${dir} limit ? offset ?`,
    )
    .bind(
      ...args,
      ...params,
      ...(cursor ? [cursor.created, cursor.code] : []),
      size,
      cursor ? 0 : current * size,
    )
    .all<{
      created: number;
      code: string;
      amount: number;
      drawId: string;
      quantity: number;
      status: string;
      nums?: string;
    }>();
  if (cursor?.back) rows.results.reverse();
  const ids = [...new Set(rows.results.map((r) => r.drawId))];
  const metadata = ids.length
    ? (
        await db
          .prepare(
            `select d.id,l.slug,d.status,d.ends,json_extract(d.config,'$.title') title,json_extract(d.config,'$.scheduled') scheduled,json_extract(d.config,'$.first') first,json_extract(d.config,'$.count') capacity,json_extract(d.config,'$.opens') opens,json_extract(d.config,'$.closes') closes,length(json_extract(d.config,'$.cover')) cover,p.published from numbered_draws d join numbered_links l on l.drawId=d.id left join draw_official p on p.drawId=d.id and p.published is not null where d.id in(select value from json_each(?))`,
          )
          .bind(JSON.stringify(ids))
          .all<
            Config & {
              id: string;
              slug: string;
              status: string;
              ends: number;
              published: number;
              capacity: number;
            }
          >()
      ).results
    : [];
  const items = rows.results.map(({ drawId, nums, ...r }) => {
    const d = metadata.find((x) => x.id === drawId)!;
    return {
      ...r,
      title: d.title,
      scheduled: d.scheduled,
      state: status(d.status, d, d.ends, now),
      slug: d.slug,
      cover: d.cover ? "/api/publico/" + d.slug + "?imagem=0" : "",
      published: !!d.published,
      ...(group
        ? {
            width: String(d.first + d.capacity - 1).length,
            numbers: nums ? JSON.parse(nums) : [],
          }
        : {}),
    };
  });
  const name = await db
    .prepare(
      "select substr(x.name,1,instr(x.name||' ',' ')-1) firstName from buyer_history h join numbered_orders o on o.id=h.orderId join order_details x on x.orderId=h.orderId where " +
        scope +
        " order by h.created desc,h.code desc limit 1",
    )
    .bind(...args)
    .first<string>("firstName");
  let numbers: number[] | undefined;
  if (group) {
    const offset = Number(b.numberOffset || 0),
      limit = b.copy === true ? 1000000 : Number(b.numberLimit || 120);
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > 1000000 ||
      (b.copy !== true && ![24, 120].includes(limit))
    )
      return invalid();
    const needle = String(b.numberSearch ?? "");
    if (needle && !/^\d{1,12}$/.test(needle)) return invalid();
    const sold = await db
      .prepare(
        `select t.number from numbered_tickets t join buyer_history h on h.orderId=t.orderId join numbered_orders o on o.id=h.orderId left join pix_control f on f.orderId=o.id where t.drawId=? and t.state='sold' and ${scope} and ${situation}='paid' ${needle ? "and t.number=?" : ""} order by t.number limit ? offset ?`,
      )
      .bind(
        args.at(-1)!,
        ...args,
        ...(needle ? [Number(needle)] : []),
        limit,
        offset,
      )
      .all<{ number: number }>();
    numbers = sold.results.map((x) => x.number);
  }
  return response({
    items,
    count,
    current,
    stats: { ...stats, results: !!stats.results },
    numbers,
    name,
    verified: !!identity,
    now,
  });
}
