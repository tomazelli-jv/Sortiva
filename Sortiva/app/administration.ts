import { mac, response, throttle } from "./orders";
import { validCpf, orderStates } from "./identity";
import {
  defaults,
  period,
  periods,
  reports,
  tabs,
  type Row,
} from "./admin-model";
import { status, states, type Config } from "./numbered";
import {
  ledger,
  summary,
  transaction,
  participants,
  performance,
  series,
  sales,
} from "./admin-query";
type Environment = {
  PAYMENT_PROVIDER?: string;
  OTP_PROVIDER?: string;
  CHECKOUT_SECRET?: string;
  PAYMENT_ENVIRONMENT?: string;
};
const bad = () =>
  response({ error: "Confira os filtros e o período informado." }, 400);
export async function administration(
  db: D1Database,
  b: Record<string, string>,
  env: Environment,
) {
  const now = Date.now(),
    audit = (name: string) =>
      db.prepare("insert into admin_log values(?,?)").bind(now, name).run();
  if (b.op === "save") {
    const settings = { ...defaults };
    for (const k of Object.keys(settings) as (keyof typeof defaults)[]) {
      if (
        typeof b[k] !== "string" ||
        b[k].length > (k === "rules" ? 5000 : 250)
      )
        return bad();
      settings[k] = b[k].trim();
    }
    if (
      !settings.organizer ||
      settings.timezone !== defaults.timezone ||
      !/^\d{1,4}$/.test(settings.minutes) ||
      +settings.minutes < 1 ||
      +settings.minutes > 1440 ||
      (settings.logo && !/^https:\/\/[^\s]+$/.test(settings.logo)) ||
      (settings.email && !/^\S+@\S+\.\S+$/.test(settings.email)) ||
      (settings.phone && !/^[+\d ()-]{8,20}$/.test(settings.phone))
    )
      return bad();
    await db.batch([
      db
        .prepare("insert or replace into admin_config values(1,?)")
        .bind(JSON.stringify(settings)),
      db.prepare("insert into admin_log values(?,'settings')").bind(now),
    ]);
    return response({ ok: true });
  }
  const settings = JSON.parse(
    (await db
      .prepare("select settings from admin_config where id=1")
      .first<string>("settings")) || JSON.stringify(defaults),
  );
  if (b.op === "settings")
    return response({
      settings,
      info: {
        Pagamento: env.PAYMENT_PROVIDER || "Não configurado",
        Ambiente: env.PAYMENT_ENVIRONMENT || "Homologação",
        Notificações: env.OTP_PROVIDER || "Não configurado",
        ...(await db
          .prepare(
            "select (select max(checked) from pix_control where attempts=0) Comunicação,(select max(verifiedAt) from pix_events) Webhook,(select max(at) from admin_log where action='maintenance') Processamento",
          )
          .first()),
      },
    });
  const {
      draw = "",
      q = "",
      source = "",
      state = "",
      person = "",
      cpf = "",
      sort = "",
      format = "",
    } = b,
    p = Number(b.period ?? 3),
    g = Number(b.group ?? 1),
    type = Number(b.report ?? 1),
    tab = Number(b.tab ?? 0),
    size = Number(b.size ?? 10),
    page = Number(b.page ?? 0);
  const [a, z] = period(p, now, b.from, b.to);
  if (
    !periods[p] ||
    !reports[type] ||
    !tabs[tab] ||
    ![0, 1, 2, 3].includes(g) ||
    ![10, 25, 50].includes(size) ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > 100000 ||
    ![a, z].every(Number.isSafeInteger) ||
    a < 0 ||
    a >= z ||
    ![q, draw, person, cpf, sort].every(
      (x) => typeof x === "string" && x.length <= 100,
    ) ||
    !["", "legacy", "mock", "asaas", "local"].includes(source) ||
    (state && !Object.hasOwn(orderStates, state)) ||
    (cpf && (!validCpf(cpf) || !env.CHECKOUT_SECRET)) ||
    !["", "xlsx", "csv", "pdf"].includes(format)
  )
    return bad();
  if (format && !(await throttle(db, "admin-export", 10)))
    return response(
      { error: "Limite de exportações por minuto atingido." },
      429,
    );
  if (cpf) await audit("cpf");
  const args = [
    draw,
    source,
    state,
    q,
    cpf ? await mac(env.CHECKOUT_SECRET!, "cpf:" + cpf) : "",
    person,
  ];
  const scope = `with scoped as (select * from ops_orders where (?1='' or drawId=?1) and iif(?2='',source!='legacy',source=?2) and (?3='' or situation=?3) and (?4='' or instr(lower(coalesce(name,'')||' '||coalesce(code,'')||' '||title),lower(?4))) and (?5='' or participant=?5) and (?6='' or participant=(select participant from ops_orders where code=?6)) ${["", "", "and situation='pending'", "and reconciliation is not null", "and returned>0", "and (situation='late' or attempts>=5)"][tab]}),records as (${ledger(a, z)}) `;
  const query = (sql: string) => db.prepare(scope + sql).bind(...args);
  const draws = db
    .prepare(
      `select d.id,json_extract(config,'$.title') title,json_extract(config,'$.opens') opens,json_extract(config,'$.closes') closes,json_extract(config,'$.scheduled') scheduled,json_extract(config,'$.count') capacity,json_extract(config,'$.price') price,length(json_extract(config,'$.cover')) cover,slug,d.status,d.updated,d.ends,
 (select label from draw_official where drawId=d.id and ends<=?1) victor,
 (select published from draw_official where drawId=d.id) published,
 (select selected from draw_official where drawId=d.id) selected,
 iif(d.status='closed',exists(select 1 from draw_issues where drawId=d.id),0) impediment,
 (select count(*) from numbered_tickets where drawId=d.id and state='sold') sold,
 (select count(*) from numbered_tickets where drawId=d.id and state='reserved' and expires>?) reserved,
 (select count(*) from numbered_tickets where drawId=d.id and state='blocked') blocked,
 (select coalesce(sum(amount),0) from ops_orders where drawId=d.id and paid is not null and iif(?2='',source!='legacy',source=?2)) gross
 from numbered_draws d left join numbered_links l on l.drawId=d.id order by updated desc limit 500`,
    )
    .bind(now, source);
  const base = [draws, query(summary(a, z))];
  const read = (result: D1Result<Row>[]) => ({
    now,
    settings,
    draws: result[0].results.map((r) => {
      const s = status(
        String(r.status),
        r as unknown as Config,
        Number(r.ends),
        now,
      );
      return {
        ...r,
        id: r.id,
        title: r.title,
        state: s,
        label: states[s],
        available:
          Number(r.capacity) -
          Number(r.sold) -
          Number(r.reserved) -
          Number(r.blocked),
        potential: (Number(r.capacity) - Number(r.blocked)) * Number(r.price),
      };
    }),
    metrics: result[1].results[0],
  });
  if (b.op === "profile" && person) {
    await audit("participant");
    const rows = await query(
      `select title, count(*) orders,sum(iif(paid is not null,amount,0)) gross,group_concat(iif(status='paid',substr(numbers,2,length(numbers)-2),null),', ') tickets,(select winner from numbered_draws d where d.id=r.drawId and d.ends<=${now} and d.participant=r.participant) prize from records r where cohort or confirmed group by drawId limit 100`,
    ).all();
    return response({ groups: rows.results });
  }
  if (b.op === "dashboard") {
    const result = await db.batch<Row>([
      ...base,
      query(summary(Math.max(0, a - (z - a)), a)),
      query(series(g, a, z)),
      query(
        "select situation label,count(*) value from records where cohort group by situation",
      ),
      query(performance),
      query(
        "select strftime('%H',paid/1000,'unixepoch','-3 hours') label,count(*) value from records where confirmed group by label",
      ),
      query(
        `select code,title,drawId,coalesce(reason,'Conferir cobrança') reason,coalesce(checked,created) at from scoped where situation='late' or attempts>=5 or (situation='pending' and expires<${now}) order by at desc limit 30`,
      ),
      db
        .prepare(
          `select numbered_audit.action,at,json_extract(details,'$.code') code,json_extract(config,'$.title') title,json_extract(details,'$.gross') amount from numbered_audit join numbered_draws on id=drawId where (?1='' or drawId=?1) and at>=?2 and at<?3 order by at desc limit 12`,
        )
        .bind(draw, a, z),
      db.prepare(
        "select at,substr(eventId,1,10) ref from pix_unmatched u where not exists(select 1 from pix_charges where externalId=u.externalId) order by at desc limit 20",
      ),
    ]);
    return response({
      ...read(result),
      previous: a ? result[2].results[0] : null,
      series: result[3].results.reverse(),
      distribution: result[4].results,
      performance: result[5].results,
      hours: result[6].results,
      alerts: result[7].results,
      activity: result[8].results,
      unmatched: result[9].results,
    });
  }
  const history = `select json_extract(config,'$.title') Sorteio,'Números' Modalidade,json_extract(config,'$.scheduled') Previsão,iif(ends<=${now},ends,null) Realização,iif(ends<=${now},'finished',status) Situação,(select count(distinct participant) from scoped where drawId=d.id and paid is not null and code is not null) Participantes,(select count(*) from numbered_tickets where drawId=d.id and state='sold') Vendidos,(select sum(amount) from scoped where drawId=d.id and paid is not null) Bruto,iif(ends<=${now},winner,null) Resultado,json_extract(config,'$.prize') Prêmio,(select label from draw_official where drawId=d.id and ends<=${now}) Ganhador,(select total from draw_runs where drawId=d.id) Participações,(select actor from draw_runs where drawId=d.id) Responsável,(select published from draw_official where drawId=d.id) Publicação,id _id from numbered_draws d where (status in ('closed','cancelled') or ends<=${now} or (status in ('published','paused') and unixepoch(json_extract(config,'$.closes')||'-03:00')*1000<=${now})) and (?1='' or id=?1) and instr(lower(json_extract(config,'$.title')),lower(?4)) and coalesce(ends,updated)>=${a} and coalesce(ends,updated)<${z} union all select title,'Participantes',null,iif(ends<=${now},ends,null),'finished',total,null,null,iif(ends<=${now},winner,null),prize,null,null,null,null,null from draws where ?1='' and ends>=${a} and ends<${z} and ends<=${now} and instr(lower(title),lower(?4))`;
  const numbers = `select printf('%0*d',length(json_extract(config,'$.count')+json_extract(config,'$.first')-1),t.number) Número,r.title Sorteio,t.state Situação,r.code Pedido,substr(r.name,1,1)||'•••' Comprador,t.reserved Reserva,t.paid Confirmação from numbered_tickets t join records r on r.id=t.orderId join numbered_draws d on d.id=t.drawId where cohort or confirmed`;
  const sql = [
    sales,
    `select ${transaction} from records where ${tab === 4 ? "refunds" : "cohort or confirmed or refunds"}`,
    participants,
    performance,
    `select ${transaction},reason Motivo from records where ${tab === 4 ? "refunds" : "cohort or confirmed or refunds"}`,
    numbers,
    history,
  ][type];
  const validColumns = [
    "Sorteio Pedidos Pagamentos Números Bruto Taxas Devoluções Líquido Taxas_ausentes",
    "Código Sorteio Comprador Qtd. Forma Valor Bruto Taxa Líquido Situação Criação Pagamento Conciliação Devoluções Devolução Verificação",
    "Comprador CPF WhatsApp Pedidos Pagamentos Números Pago Primeira_compra Última_compra Sorteios",
    "Sorteio Capacidade Vendidos Ocupação_% Potencial Bruto",
    "Código Sorteio Comprador Qtd. Forma Valor Bruto Taxa Líquido Situação Criação Pagamento Conciliação Devoluções Devolução Verificação Motivo",
    "Número Sorteio Situação Pedido Comprador Reserva Confirmação",
    "Sorteio Modalidade Previsão Realização Situação Participantes Vendidos Bruto Resultado Prêmio Ganhador Participações Responsável Publicação",
  ];
  if (
    sort &&
    !validColumns[type].split(" ").some((k) => k.replaceAll("_", " ") === sort)
  )
    return bad();
  const order = sort
    ? '"' + sort + '"'
    : ["Bruto", "Criação", "Pago", "Bruto", "Criação", "Reserva", "Realização"][
        type
      ];
  const limit = format ? (format === "pdf" ? 1500 : 15000) : size;
  const result = await db.batch<Row>([
    ...base,
    query(
      `select *,count(*) over() _count from (${sql}) order by ${order} ${b.asc ? "asc" : "desc"},1,2,3 limit ${limit} offset ${format ? 0 : size * page}`,
    ),
  ]);
  const data = read(result),
    rows = result[2].results,
    count = Number(rows[0]?._count || 0);
  if (format) {
    if (count > limit)
      return response(
        { error: "Refine os filtros. Limite de " + limit + " registros." },
        422,
      );
    await audit("export-" + type + "-" + format);
    const { download } = await import("./admin-export");
    return download(
      format,
      reports[type],
      rows,
      data.metrics,
      [
        periods[p],
        a === 0
          ? "Desde o início"
          : new Date(a).toLocaleDateString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            }),
        new Date(z - 1).toLocaleDateString("pt-BR", {
          timeZone: "America/Sao_Paulo",
        }),
        data.draws.find((r) => r.id === draw)?.title || "Todos",
        source || "Sem legados",
        state,
        tabs[tab],
        q ? "Busca aplicada" : "",
        person || cpf ? "Identidade filtrada" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  return response({ ...data, rows, count });
}
