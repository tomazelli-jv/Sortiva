import { checkCode, openPix, financial, metrics } from "./finance";
import type { Provider } from "./payment-provider";
import { digest } from "./spin";
import { identify, orderStates } from "./identity";
import { status, type Config } from "./numbered";
import { sampleAvailable } from "./public-model";
type Input = Record<string, unknown>;
const encoding = new TextEncoder();
const hex = (b: ArrayBuffer) =>
  Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
export async function mac(secret: string, text: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoding.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, encoding.encode(text)));
}
export async function protect(secret: string, contact: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", encoding.encode("contact:" + secret)),
    "AES-GCM",
    false,
    ["encrypt"],
  );
  return (
    hex(iv.buffer) +
    hex(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        encoding.encode(contact),
      ),
    )
  );
}
export const response = (body: object, code = 200) =>
  Response.json(body, {
    status: code,
    headers: { "Cache-Control": "private, no-store" },
  });
const issue = (error: string, code = 409, extra: object = {}) =>
  response({ error, ...extra }, code);
const protectedCharge =
  "EXISTS(SELECT 1 FROM pix_charges p WHERE p.orderId=numbered_orders.id AND p.reconciled IS NULL)";
export async function sweep(db: D1Database, maintenance = false) {
  const now = Date.now();
  const updates = [
    db
      .prepare(
        `UPDATE numbered_orders SET status=CASE WHEN ${protectedCharge} THEN 'late' ELSE 'expired' END
 WHERE status='pending' AND paid IS NULL AND expires<=?`,
      )
      .bind(now),
  ];
  if (maintenance) {
    updates.push(
      db.prepare("DELETE FROM order_throttle WHERE until<?").bind(now),
    );
    updates.push(
      db
        .prepare(
          "UPDATE order_details SET name='Anonimizado',contact=NULL,phoneMask='—',cpfMask='—' WHERE contact IS NOT NULL AND orderId IN (SELECT id FROM numbered_orders WHERE status IN ('expired','cancelled') AND expires<?)",
        )
        .bind(now - 30 * 86400000),
    );
  }
  return db.batch(updates);
}
const join = " FROM numbered_orders o JOIN order_details x ON x.orderId=o.id ";
const fields =
  "x.code,x.name,x.phoneMask,x.cpfMask,x.mode,x.quantity,x.unit,x.manualCount,x.ruleVersion,x.accepted,x.cancelled,o.status,o.created,o.expires,o.paid,o.amount";
type Stored = {
  numbers: string;
  name: string;
  code: string;
  status: string;
  fingerprint: string;
  idem: string;
  sessionHash: string;
  drawId: string;
};
function render(r: Stored, admin = false) {
  const { numbers, name, code, status } = r;
  const order = {
    ...r,
    name: admin ? name : name.slice(0, 1) + "•••",
    numbers: JSON.parse(numbers),
    code,
    status,
  } as Record<string, unknown>;
  for (const k of ["sessionHash", "idem", "fingerprint", "drawId"])
    delete order[k];
  return order;
}
async function find(db: D1Database, where: string, args: string[]) {
  return db
    .prepare(
      "SELECT " +
        fields +
        ",x.numbers,x.fingerprint,x.idem,x.sessionHash,o.drawId" +
        join +
        "WHERE " +
        where +
        " ORDER BY o.created DESC LIMIT 1",
    )
    .bind(...args)
    .first<Stored>();
}
export async function throttle(
  db: D1Database,
  key: string,
  max: number,
  ms = 60000,
) {
  const bucket = key + ":" + Math.floor(Date.now() / ms);
  const result = await db
    .prepare(
      "INSERT INTO order_throttle VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<?",
    )
    .bind(bucket, Date.now() + ms, max)
    .run();
  return !!result.meta.changes;
}
export async function cancelOrder(
  db: D1Database,
  code: string,
  session?: string,
) {
  await sweep(db);
  const guard = session ? " AND sessionHash=?" : "";
  const args = session ? [code, session] : [code];
  const now = Date.now();
  const result = await db.batch([
    db
      .prepare(
        "UPDATE order_details SET actor=? WHERE code=?" +
          guard +
          " AND orderId IN (SELECT id FROM numbered_orders WHERE status='pending' AND paid IS NULL AND expires>?)",
      )
      .bind(session ? "buyer" : "admin", ...args, now),
    db
      .prepare(
        `UPDATE numbered_orders SET status='cancelled' WHERE id=(SELECT orderId FROM order_details WHERE code=?${guard}) AND status='pending' AND paid IS NULL AND expires>? AND NOT ${protectedCharge}`,
      )
      .bind(...args, now),
  ]);
  return result[1].meta.changes
    ? response({ cancelled: true })
    : issue("Reserva indisponível para cancelamento.");
}
export async function buyerOperation(
  db: D1Database,
  b: Input,
  session: string,
  secret: string,
  pix?: Provider,
) {
  const slug = String(b.slug || "");
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return issue("Sorteio inválido.", 400);
  const current = async () =>
    db
      .prepare(
        "SELECT id,version,status,ends,json_remove(config,'$.images','$.cover') config FROM numbered_draws d JOIN numbered_links l ON l.drawId=d.id WHERE l.slug=? AND d.status!='draft'",
      )
      .bind(slug)
      .first<{
        id: string;
        config: string;
        version: number;
        status: string;
        ends: number;
      }>();
  const draw = await current();
  if (!draw) return issue("Sorteio indisponível.", 404);
  await sweep(db);
  const id = draw.id;
  const active = () =>
    find(
      db,
      "x.sessionHash=? AND o.drawId=? AND o.status IN ('pending','late')",
      [session, id],
    );
  const returned = async (r: Stored | null) => {
    if (r && pix && b.op === "reserve" && r.status === "pending") {
      const { person } = identify(b.buyer);
      await openPix(db, pix, r.code, session, person);
      r = await find(db, "x.sessionHash=? AND x.code=?", [session, r.code]);
    }
    return response({
      order: r
        ? {
            ...render(r),
            pix: await financial(db, r.code),
            ...(r.status === "paid" ? { name: r.name } : {}),
          }
        : null,
      now: Date.now(),
    });
  };
  if (
    b.op === "verify" &&
    pix &&
    typeof b.code === "string" &&
    (await throttle(db, "verify:" + session, 10))
  )
    await checkCode(db, pix, b.code, session);
  if (b.op === "recover" || b.op === "verify") {
    const row = b.code
      ? await find(db, "x.sessionHash=? AND o.drawId=? AND x.code=?", [
          session,
          id,
          String(b.code),
        ])
      : await active();
    return returned(row);
  }
  if (b.op === "cancel" && typeof b.code === "string") {
    if (pix && (await checkCode(db, pix, b.code, session, true))) {
      const row = await find(db, "x.sessionHash=? AND x.code=?", [
        session,
        b.code,
      ]);
      return row?.status === "cancelled"
        ? response({ cancelled: true })
        : issue("Cancelamento em verificação. Consulte o pedido.");
    }
    return cancelOrder(db, b.code, session);
  }
  if (
    b.op !== "reserve" ||
    typeof b.key !== "string" ||
    !/^[a-f0-9-]{36}$/.test(b.key)
  )
    return issue("Operação inválida.", 400);
  const { person, errors } = identify(b.buyer);
  if (Object.keys(errors).length)
    return issue("Revise os dados.", 400, { errors });
  const c = JSON.parse(draw.config) as Config;
  const manual = b.manual as number[],
    auto = b.auto as number;
  if (
    !Array.isArray(manual) ||
    manual.length > c.max ||
    manual.some(
      (n) => !Number.isSafeInteger(n) || n < c.first || n >= c.first + c.count,
    ) ||
    new Set(manual).size !== manual.length ||
    !Number.isSafeInteger(auto) ||
    auto < 0
  )
    return issue("Seleção inválida.", 400);
  const qty = manual.length + auto;
  if (
    qty < c.min ||
    qty > c.max ||
    (c.selection === "manual" && auto) ||
    (c.selection === "random" && manual.length)
  )
    return issue("Confira a quantidade e a modalidade.", 400);
  const unit = c.price,
    amount = unit * qty;
  if (
    b.unit !== unit ||
    b.total !== amount ||
    b.regulation !== c.rules ||
    b.minutes !== c.minutes
  )
    return issue("As condições mudaram. Confira o sorteio novamente.");
  const participant = await mac(secret, "cpf:" + person.cpf);
  const fingerprint = await mac(
    secret,
    JSON.stringify([
      id,
      person,
      [...manual].sort((a, b) => a - b),
      auto,
      amount,
      c.rules,
      c.minutes,
    ]),
  );
  const repeated = () =>
    find(db, "x.sessionHash=? AND x.idem=?", [session, String(b.key)]);
  const replay = (r: Stored) =>
    r.fingerprint === fingerprint
      ? returned(r)
      : issue("Esta operação já foi usada com outros dados.");
  const prior = await repeated();
  if (prior) return replay(prior);
  const previous = await active();
  if (previous) return replay(previous);
  if (status(draw.status, c, draw.ends, Date.now()) !== "open")
    return issue("Sorteio fechado para reservas.");
  if (!(await throttle(db, "create:" + session, 24, 600000)))
    return issue("Muitas solicitações. Aguarde alguns minutos.", 429);
  const contact = await protect(
    secret,
    JSON.stringify({ phone: person.phone, email: person.email }),
  );
  const version = await digest(c.rules);
  for (let attempt = 0; attempt < 10; attempt++) {
    const now = Date.now();
    const used = await db
      .prepare(
        "SELECT json_group_array(number) nums FROM numbered_tickets WHERE drawId=? AND state<>'available'",
      )
      .bind(id)
      .first<string>("nums");
    const excluded: number[] = JSON.parse(used || "[]");
    const taken = new Set(excluded);
    const unavailable = manual.filter((n) => taken.has(n));
    const available = c.count - taken.size;
    if (unavailable.length || available < qty) {
      const existing = (await repeated()) ?? (await active());
      if (existing) return replay(existing);
      return issue(
        "Disponibilidade alterada. Restam " +
          available +
          " números. Revise sua seleção.",
        409,
        { unavailable, available },
      );
    }
    const picked = [
      ...manual,
      ...sampleAvailable(c.first, c.count, [...excluded, ...manual], auto),
    ];
    const oid = crypto.randomUUID(),
      code =
        "SV-" +
        crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
    try {
      await db.batch([
        db
          .prepare(
            "INSERT INTO numbered_orders(id,drawId,participant,amount,status,created,expires) VALUES(?,?,?,?,'pending',?,?)",
          )
          .bind(oid, id, participant, amount, now, now + c.minutes * 60000),
        db
          .prepare(
            `INSERT INTO order_details(orderId,code,sessionHash,idem,fingerprint,name,cpfMask,phoneMask,contact,mode,quantity,unit,numbers,manualCount,ruleVersion,accepted,actor,drawVersion)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'buyer',?)`,
          )
          .bind(
            oid,
            code,
            session,
            b.key,
            fingerprint,
            person.name,
            "***.***." + person.cpf.slice(6, 9) + "-**",
            "(**) *****-" + person.phone.slice(-4),
            contact,
            auto ? (manual.length ? "mixed" : "random") : "manual",
            qty,
            unit,
            JSON.stringify(picked),
            manual.length,
            version,
            now,
            draw.version,
          ),
        db
          .prepare("UPDATE buyer_history SET recipient=? WHERE orderId=?")
          .bind(await mac(secret, "phone:" + person.phone), oid),
      ]);
      return returned(await repeated());
    } catch (e) {
      const existing = (await repeated()) ?? (await active());
      if (existing) return replay(existing);
      const message = e instanceof Error ? e.message : "";
      if (message.includes("checkout_limit"))
        return issue("Limite acumulado por CPF excedido neste sorteio.");
      if (message.includes("checkout_closed"))
        return issue("As condições mudaram. Confira o sorteio novamente.");
      if (
        !/numbered_tickets|invalid ticket|protected ticket|UNIQUE constraint/.test(
          message,
        )
      )
        throw e;
    }
  }
  return issue("A disponibilidade mudou. Revise a seleção e tente novamente.");
}
export async function manageOrders(db: D1Database, b: Input, pix?: Provider) {
  if (
    pix &&
    typeof b.code === "string" &&
    (b.op === "cancelOrder" || b.op === "checkPayment")
  ) {
    if (await checkCode(db, pix, b.code, undefined, b.op === "cancelOrder")) {
      const row = await find(db, "x.code=?", [b.code]);
      return b.op === "checkPayment" || row?.status === "cancelled"
        ? response({ ok: true })
        : issue("Em análise");
    }
  }
  if (b.op === "cancelOrder" && typeof b.code === "string")
    return cancelOrder(db, b.code);
  if (b.op === "sweep") {
    await sweep(db, true);
    return response({ ok: true });
  }
  await sweep(db);
  const id = String(b.id);
  if (b.op === "detail") {
    const row = await find(db, "o.drawId=? AND x.code=?", [id, String(b.code)]);
    return row
      ? response({
          order: {
            ...render(row, true),
            pix: await financial(db, row.code, true),
          },
          now: Date.now(),
        })
      : issue("Pedido não encontrado.", 404);
  }
  const page = Number(b.page ?? 0),
    text = String(b.search ?? "").trim(),
    state = String(b.state ?? "");
  const from = b.from ? Date.parse(String(b.from) + "T00:00:00-03:00") : 0,
    to = b.to
      ? Date.parse(String(b.to) + "T23:59:59.999-03:00")
      : 8640000000000000;
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    page > 1000000 ||
    text.length > 120 ||
    (state && !Object.hasOwn(orderStates, state)) ||
    !Number.isFinite(from + to) ||
    from > to
  )
    return issue("Confira os filtros.", 400);
  const filter =
    join +
    " LEFT JOIN pix_control f ON f.orderId=o.id LEFT JOIN pix_charges c ON c.orderId=o.id " +
    " WHERE o.drawId=? AND (instr(lower(x.name),lower(?))>0 OR instr(lower(x.code),lower(?))>0) AND (?='' OR iif(f.state='review','late',o.status)=?) AND o.created BETWEEN ? AND ?";
  const args = [id, text, text, state, state, from, to];
  const [list, count, totals] = await db.batch([
    db
      .prepare(
        "SELECT " +
          fields +
          ",f.state paymentState,c.externalId,f.net,f.gross" +
          filter +
          " ORDER BY o.created DESC,x.code LIMIT 10 OFFSET ?",
      )
      .bind(...args, page * 10),
    db.prepare("SELECT count(*) n" + filter).bind(...args),
    db
      .prepare(
        "SELECT status,count(*) n,sum(amount) amount FROM numbered_orders WHERE drawId=? GROUP BY status",
      )
      .bind(id),
  ]);
  return response({
    unmatched: (
      await db
        .prepare(
          "SELECT externalId,kind,at FROM pix_unmatched ORDER BY at DESC LIMIT 10",
        )
        .all()
    ).results,
    payments: await metrics(db, id),
    items: list.results,
    count: (count.results[0] as { n: number }).n,
    totals: totals.results,
    now: Date.now(),
  });
}
