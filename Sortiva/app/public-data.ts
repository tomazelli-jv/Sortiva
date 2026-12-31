import { status, type Config } from "./numbered";
import {
  capacity,
  notice,
  validRequest,
  sampleAvailable,
  type Browse,
  type Info,
  type Availability,
  type Answer,
} from "./public-model";
export const permitted = (bindings: { SORTIVA_STAGE?: string }) =>
  (!bindings.SORTIVA_STAGE && import.meta.env?.DEV) || bindings.SORTIVA_STAGE === "homologacao";
const validSlug = /^[a-z0-9][a-z0-9-]{0,99}$/;
const main = `FROM numbered_draws d JOIN numbered_links l ON d.id=l.drawId WHERE l.slug=?1 AND d.status!='draft'`;
export async function picture(db: D1Database, slug: string, i: number) {
  if (!validSlug.test(slug) || !Number.isInteger(i) || i < 0 || i > 4)
    return null;
  return db
    .prepare("SELECT json_extract(config,?2) AS src " + main)
    .bind(slug, i === 0 ? "$.cover" : "$.images[" + (i - 1) + "]")
    .first<string>("src");
}
export async function consult(
  db: D1Database,
  slug: string,
  request?: Browse,
): Promise<Answer | null> {
  if (!validSlug.test(slug)) return null;
  const now = Date.now();
  const row = await db
    .prepare(
      `SELECT d.id,d.status,d.ends,(select number from draw_official where drawId=d.id and published is not null) winner,(select label from draw_official where drawId=d.id and published is not null) winnerName,json_remove(d.config,'$.cover','$.images') cfg,
 length(json_extract(config,'$.cover')) hasCover,json_array_length(config,'$.images') extras,
 (SELECT count(*) FROM numbered_tickets WHERE drawId=d.id AND state='sold') sold,
 (SELECT count(*) FROM numbered_tickets WHERE drawId=d.id AND state='blocked') blocked,
 (SELECT count(*) FROM numbered_tickets WHERE drawId=d.id AND state='reserved' AND expires>?2) reserved
 ${main}`,
    )
    .bind(slug, now)
    .first<{
      id: string;
      cfg: string;
      status: string;
      ends: number;
      winner: number | null;
      winnerName: string;
      hasCover: number;
      extras: number;
      sold: number;
      blocked: number;
      reserved: number;
    }>();
  if (!row) return null;
  const c = JSON.parse(row.cfg) as Config;
  const state = status(row.status, c, row.ends, now);
  const {
    title,
    description,
    prize,
    prizeDescription,
    count,
    first,
    price,
    min,
    max,
    limit,
    selection,
    opens,
    closes,
    scheduled,
    rules,
    instructions,
    minutes,
  } = c;
  const info: Info = {
    title,
    description,
    prize,
    prizeDescription,
    count,
    first,
    price,
    min,
    max,
    limit,
    selection,
    opens,
    closes,
    scheduled,
    rules,
    instructions:
      row.id === "isolated-demo" &&
      instructions ===
        "A revisão permite conferir o valor. Nenhum número será reservado."
        ? "Confira o valor antes de confirmar. A reserva temporária começa após a identificação e a confirmação."
        : instructions,
    minutes,
    state,
    sold: row.sold,
    reserved: row.reserved,
    available: count - row.sold - row.reserved - row.blocked,
    images: [
      ...(row.hasCover ? [0] : []),
      ...Array.from({ length: row.extras }, (_, i) => i + 1),
    ].map((i) => "/api/publico/" + slug + "?imagem=" + i),
    winner: state === "finished" ? (row.winner ?? undefined) : undefined,
    winnerName: row.winnerName || undefined,
  };
  const result: Answer = { info, cells: [], unavailable: [] };
  if (request === undefined) return result;
  if (!validRequest(request, info))
    return {
      ...result,
      error: "Confira a página, a modalidade e os limites da seleção.",
    };
  const { manual, auto, page, size, filter, review } = request;
  const reason = notice(info);
  if (reason && info.available === 0) result.unavailable = manual;
  if (reason && (state !== "open" || info.available === 0))
    return review ? { ...result, error: reason } : result;
  const start = first + page * size;
  const end = Math.min(start + size, first + count);
  const { results } = await db
    .prepare(
      `SELECT number,state FROM numbered_tickets WHERE drawId=? AND
 (number BETWEEN ? AND ? OR number IN (SELECT value FROM json_each(?)))
 AND (state IN ('sold','blocked') OR (state='reserved' AND expires>?))`,
    )
    .bind(row.id, start, end - 1, JSON.stringify(manual), now)
    .all<{ number: number; state: Availability }>();
  const busy = new Map(results.map((t) => [t.number, t.state]));
  result.unavailable = manual.filter((n) => busy.has(n));
  if (selection !== "random") {
    const values =
      filter === "selected"
        ? manual
            .filter((n) => !busy.has(n))
            .slice(page * size, (page + 1) * size)
        : Array.from({ length: end - start }, (_, i) => start + i);
    result.cells = values
      .filter((n) => filter !== "free" || !busy.has(n))
      .map((n) => ({ n, state: busy.get(n) ?? "available" }));
  }
  if (review) {
    const qty = manual.length + auto;
    if (result.unavailable.length || qty < min || qty > capacity(info))
      return {
        ...result,
        error: "A disponibilidade mudou. Confira sua seleção.",
      };
    if (auto) {
      const occupied = await db
        .prepare(
          "SELECT json_group_array(number) AS nums FROM numbered_tickets WHERE drawId=? AND (state IN ('sold','blocked') OR (state='reserved' AND expires>?))",
        )
        .bind(row.id, now)
        .first<string>("nums");
      const excluded = [...JSON.parse(occupied || "[]"), ...manual];
      if (
        new Set(excluded).size !== excluded.length ||
        count - excluded.length < auto
      )
        return {
          ...result,
          error: "Disponibilidade alterada. Tente novamente.",
        };
      result.sample = sampleAvailable(
        first,
        count,
        excluded,
        Math.min(5, auto),
      );
    }
    result.total = qty * price;
  }
  return result;
}
