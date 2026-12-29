import type { Provider } from "./payment-provider";
import { ledger, sums, totals } from "./admin-query";
import { digest } from "./spin";
type Row = {
  orderId: string;
  externalId: string;
  amount: number;
  expires: number;
  status: string;
  customer: string;
  closing: string;
  state: string;
  attempts: number;
  copyPaste: string;
  participant: string;
  reason: string;
  provider: string;
  created: number;
  draw: string;
};
const base =
  " FROM pix_control f JOIN pix_charges c ON c.orderId=f.orderId JOIN numbered_orders o ON o.id=f.orderId JOIN order_details x ON x.orderId=o.id JOIN numbered_draws d ON d.id=o.drawId ";
const load = (db: D1Database, id: string) =>
  db
    .prepare(
      "SELECT f.*,c.externalId,c.copyPaste,o.amount,o.status,o.created,o.expires,o.participant,d.status draw" +
        base +
        "WHERE f.orderId=?",
    )
    .bind(id)
    .first<Row>();
export async function openPix(
  db: D1Database,
  p: Provider,
  code: string,
  session: string,
  person: { cpf: string; name: string },
) {
  const owner = crypto.randomUUID(),
    now = Date.now();
  const id = await db
    .prepare(
      "SELECT o.id FROM numbered_orders o JOIN order_details x ON x.orderId=o.id WHERE x.code=? AND x.sessionHash=? AND o.status='pending' AND o.expires>?",
    )
    .bind(code, session, now)
    .first<string>("id");
  if (!id) return;
  const made = await db
    .prepare(
      "INSERT INTO pix_control(orderId,provider,owner,lease) VALUES(?,?,?,?) ON CONFLICT(orderId) DO NOTHING",
    )
    .bind(id, p.name, owner, now + 60000)
    .run();
  if (!made.meta.changes) return;
  try {
    const r = await load(db, id);
    if (!r) throw Error();
    const claim = await db
      .prepare(
        "INSERT OR IGNORE INTO pix_customers(provider,participant) VALUES(?,?)",
      )
      .bind(p.name, r.participant)
      .run();
    let customer = await db
      .prepare(
        "SELECT customer FROM pix_customers WHERE provider=? AND participant=?",
      )
      .bind(p.name, r.participant)
      .first<string>("customer");
    if (claim.meta.changes) {
      customer = await p.customer(r.participant, person);
      if (!customer) throw Error();
      await db
        .prepare(
          "UPDATE pix_customers SET customer=? WHERE provider=? AND participant=?",
        )
        .bind(customer, p.name, r.participant)
        .run();
    } else if (!customer) {
      for (let i = 0; i < 8 && !customer; i++) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        customer = await db
          .prepare(
            "SELECT customer FROM pix_customers WHERE provider=? AND participant=?",
          )
          .bind(p.name, r.participant)
          .first<string>("customer");
      }
    }
    if (!customer) throw Error();
    const changed = await db
      .prepare(
        "UPDATE pix_control SET customer=? WHERE orderId=? AND owner=? AND closing IS NULL AND lease>?",
      )
      .bind(customer, id, owner, Date.now())
      .run();
    if (!changed.meta.changes || Date.now() >= r.expires) throw Error();
    const external = await p.create(id, customer, r.amount, r.expires);
    if (!external) throw Error();
    await db
      .prepare(
        "UPDATE pix_charges SET externalId=? WHERE orderId=? AND externalId LIKE 'local_%'",
      )
      .bind(external, id)
      .run();
    await verify(db, p, id, owner);
  } catch {
    await failed(db, id, owner);
  }
}
async function failed(db: D1Database, id: string, owner: string) {
  const now = Date.now();
  await db
    .prepare(
      `UPDATE pix_control SET attempts=attempts+1,checked=?,reason='Consulta inconclusiva',due=?+min(900000,15000*(1<<min(attempts,6))),state=CASE WHEN state='creating' OR closing IS NOT NULL OR attempts>=5 OR EXISTS(SELECT 1 FROM numbered_orders WHERE id=? AND expires<=? AND paid IS NULL) THEN 'review' ELSE state END,owner=NULL,lease=0 WHERE orderId=? AND owner=?`,
    )
    .bind(now, now, id, now, id, owner)
    .run();
}
export async function verify(
  db: D1Database,
  p: Provider,
  id: string,
  held?: string,
) {
  const owner = held || crypto.randomUUID(),
    now = Date.now();
  if (
    !held &&
    !(
      await db
        .prepare(
          "UPDATE pix_control SET owner=?,lease=? WHERE orderId=? AND provider=? AND lease<=?",
        )
        .bind(owner, now + 60000, id, p.name, now)
        .run()
    ).meta.changes
  )
    return false;
  try {
    const r = await load(db, id);
    if (!r || p.name !== r.provider) throw Error();
    let ext = r.externalId;
    if (ext.startsWith("local_")) {
      const found = await p.locate(id);
      if (!found) throw Error();
      ext = found;
      await db
        .prepare(
          "UPDATE pix_charges SET externalId=? WHERE orderId=? AND externalId=?",
        )
        .bind(ext, id, r.externalId)
        .run();
    }
    let v = await p.read(ext);
    const matches = () =>
      v.valid &&
      v.id === ext &&
      v.ref === id &&
      !!r.customer &&
      v.customer === r.customer &&
      v.amount === r.amount &&
      (v.net === null || (v.net >= 0 && v.net <= v.amount));
    const closing =
      r.closing ||
      (Date.now() >= r.expires || r.draw === "cancelled" ? "expired" : null);
    if (
      matches() &&
      closing &&
      ["PENDING", "OVERDUE"].includes(v.status) &&
      !v.refund &&
      !r.reason?.startsWith("Divergência")
    ) {
      await p.close(ext);
      v = await p.read(ext);
    }
    let state = "review",
      reason: string | null = "Situação financeira inconclusiva";
    if (!matches())
      reason = "Divergência de valor, referência, cliente ou modalidade";
    else if (v.refund || v.status === "REFUNDED") {
      if (v.refund === r.amount && ["paid", "refunded"].includes(r.status)) {
        state = "refunded";
        reason = null;
      } else reason = "Devolução parcial ou divergente";
    } else if (v.status === "RECEIVED") {
      if (r.status === "paid" && r.state === "received") {
        state = "received";
        reason = null;
      } else if (r.status === "paid") reason = "Revisar pagamento anterior";
      else if (
        !["pending", "late"].includes(r.status) ||
        Date.now() >= r.expires ||
        (v.paid && v.paid >= r.expires)
      )
        reason = "Recebimento após prazo ou encerramento";
      else if (r.state === "review" && r.reason?.startsWith("Divergência"))
        reason = r.reason;
      else {
        state = "received";
        reason = null;
      }
    } else if (
      v.status === "DELETED" &&
      closing &&
      ["pending", "late", "expired", "cancelled"].includes(r.status)
    ) {
      state = closing;
      reason = null;
    } else if (
      v.status === "PENDING" &&
      !closing &&
      ["pending", "late"].includes(r.status) &&
      !r.reason?.startsWith("Divergência")
    ) {
      if (!r.copyPaste) {
        const qr = await p.qr(ext);
        await db.batch([
          db
            .prepare(
              "UPDATE pix_charges SET qr=?,copyPaste=? WHERE orderId=? AND reconciled IS NULL",
            )
            .bind(qr.image, qr.payload, id),
          db
            .prepare(
              "UPDATE pix_control SET qrUntil=? WHERE orderId=? AND owner=?",
            )
            .bind(qr.until, id, owner),
        ]);
      }
      state = "pending";
      reason = null;
    }
    const checked = Date.now();
    const save = (s: string, why: string | null) =>
      db
        .prepare(
          `UPDATE pix_control SET state=?,reason=?,gross=?,net=?,refunded=?,checked=?,due=?,attempts=CASE WHEN ?='review' THEN attempts+1 ELSE 0 END,lease=0,owner=NULL WHERE orderId=? AND owner=?`,
        )
        .bind(
          s,
          why,
          v.amount,
          v.net,
          matches() && v.refund >= 0 && v.refund <= r.amount ? v.refund : 0,
          checked,
          checked +
            (s === "pending"
              ? 30000
              : s === "review"
                ? Math.min(900000, 30000 * 2 ** r.attempts)
                : 3600000),
          s,
          id,
          owner,
        )
        .run();
    try {
      await save(state, reason);
    } catch (e) {
      if (!String(e).includes("unsafe_sale")) throw e;
      await save("review", "Números indisponíveis ou prazo encerrado");
    }
    return true;
  } catch {
    await failed(db, id, owner);
    return false;
  }
}
export async function checkCode(
  db: D1Database,
  p: Provider,
  code: string,
  session?: string,
  cancel = false,
) {
  const r = await db
    .prepare(
      "SELECT f.orderId,f.checked,o.status" +
        base +
        "WHERE x.code=? AND f.provider=? AND (? IS NULL OR x.sessionHash=?)",
    )
    .bind(code, p.name, session ?? null, session ?? null)
    .first<{ orderId: string; checked: number; status: string }>();
  if (!r) return false;
  if (cancel && r.status === "pending") {
    await db.batch([
      db
        .prepare("UPDATE order_details SET actor=? WHERE orderId=?")
        .bind(session ? "buyer" : "admin", r.orderId),
      db
        .prepare(
          "UPDATE pix_control SET closing='cancelled',due=0 WHERE orderId=? AND state NOT IN ('received','refunded')",
        )
        .bind(r.orderId),
    ]);
  } else if (r.checked > Date.now() - 4000) return true;
  await verify(db, p, r.orderId);
  return true;
}
export async function reconcile(db: D1Database, p?: Provider) {
  if (!p) return;
  const now = Date.now();
  const tasks = await db
    .prepare(
      `SELECT f.orderId FROM pix_control f JOIN numbered_orders o ON o.id=f.orderId WHERE f.provider=? AND f.lease<=? AND f.attempts<8 AND (f.due<=? OR (o.expires<=? AND f.state='pending' AND f.attempts=0)) AND f.state NOT IN ('refunded') ORDER BY f.due LIMIT 5`,
    )
    .bind(p.name, now, now, now)
    .all<{ orderId: string }>();
  for (const r of tasks.results) await verify(db, p, r.orderId);
  const orphans = await db
    .prepare(
      "SELECT u.* FROM pix_unmatched u JOIN pix_charges c ON u.externalId=c.externalId JOIN pix_control f ON f.orderId=c.orderId WHERE f.provider=? LIMIT 2",
    )
    .bind(p.name)
    .all<{ eventId: string; externalId: string; kind: string }>();
  for (const u of orphans.results) {
    await notifyPix(db, p, u.eventId, u.kind, u.externalId);
    await db
      .prepare(
        "DELETE FROM pix_unmatched WHERE eventId=? AND EXISTS(SELECT 1 FROM pix_events WHERE eventId=?)",
      )
      .bind(u.eventId, u.eventId)
      .run();
  }
  const events = await db
    .prepare(
      "SELECT e.eventId,c.orderId FROM pix_events e JOIN pix_charges c ON c.externalId=e.chargeId JOIN pix_control f ON f.orderId=c.orderId WHERE e.handledAt IS NULL AND f.provider=? AND f.attempts<8 AND (f.attempts=0 OR f.due<=?) LIMIT 3",
    )
    .bind(p.name, now)
    .all<{ eventId: string; orderId: string }>();
  for (const e of events.results)
    if (await verify(db, p, e.orderId)) await handled(db, e.eventId);
}
const handled = (db: D1Database, key: string) =>
  db
    .prepare(
      "UPDATE pix_events SET handledAt=? WHERE eventId=? AND handledAt IS NULL",
    )
    .bind(Date.now(), key)
    .run();
export async function notifyPix(
  db: D1Database,
  p: Provider,
  key: string,
  kind: string,
  ext: string,
) {
  const hash = await digest(JSON.stringify([kind, ext]));
  const id = await db
    .prepare(
      "SELECT c.orderId FROM pix_charges c JOIN pix_control f ON f.orderId=c.orderId WHERE c.externalId=? AND f.provider=?",
    )
    .bind(ext, p.name)
    .first<string>("orderId");
  if (!id) {
    await db
      .prepare("INSERT OR IGNORE INTO pix_unmatched VALUES(?,?,?,?,?)")
      .bind(key, ext, kind, Date.now(), hash)
      .run();
    return;
  }
  const inserted = await db
    .prepare(
      "INSERT OR IGNORE INTO pix_events(eventId,chargeId,verifiedAt,kind,payloadHash) VALUES(?,?,?,?,?)",
    )
    .bind(key, ext, Date.now(), kind, hash)
    .run();
  if (inserted.meta.changes && (await verify(db, p, id)))
    await handled(db, key);
}
export async function financial(db: D1Database, code: string, admin = false) {
  if (!admin)
    return db
      .prepare(
        "SELECT f.provider,f.state,CASE WHEN f.state='pending' AND o.expires>?1 AND f.closing IS NULL THEN c.copyPaste END payload,CASE WHEN f.state='pending' AND o.expires>?1 AND f.closing IS NULL THEN c.qr END image" +
          base +
          "WHERE x.code=?2",
      )
      .bind(Date.now(), code)
      .first();
  const row = await db
    .prepare(
      "SELECT f.provider,f.state,f.reason,f.checked,f.net,f.gross,f.refunded,f.attempts,c.externalId" +
        base +
        "WHERE x.code=?",
    )
    .bind(code)
    .first();
  if (!row) return null;
  const events = await db
    .prepare(
      "SELECT kind,verifiedAt,handledAt FROM pix_events WHERE chargeId=? ORDER BY verifiedAt DESC LIMIT 30",
    )
    .bind(row.externalId)
    .all();
  const history = await db
    .prepare(
      "SELECT action,at FROM numbered_audit WHERE json_extract(details,'$.code')=? ORDER BY at DESC LIMIT 30",
    )
    .bind(code)
    .all();
  return { ...row, events: events.results, history: history.results };
}
export async function metrics(db: D1Database, id: string) {
  return (
    await db
      .prepare(
        `with scoped as (select * from ops_orders where drawId=? and source not in ('legacy','local')) select *,payments paid,iif(missing,null,net) knownNet from (select ${totals} from (select source provider,count(*) n,${sums} from (${ledger(0, Number.MAX_SAFE_INTEGER)}) group by source))`,
      )
      .bind(id)
      .all()
  ).results;
}
