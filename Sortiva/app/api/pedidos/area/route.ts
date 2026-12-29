import { env } from "cloudflare:workers";
import {
  authenticate,
  cookie,
  deviceValid,
  expired,
  randomToken,
  setCookie,
  unseal,
  verified,
  type Environment,
} from "../../../buyer-auth";
import { mac, response, throttle, sweep, cancelOrder } from "../../../orders";
import { digest } from "../../../spin";
import { status, type Config } from "../../../numbered";
import { provider, type Settings } from "../../../payment-provider";
import { checkCode, financial } from "../../../finance";
import { permitted } from "../../../public-data";
export const dynamic = "force-dynamic";
type Row = {
  sessionHash: string;
  contact: string;
  name: string;
  code: string;
  cfg: string;
  slug: string;
  quantity: number;
  unit: number;
  amount: number;
  created: number;
  expires: number;
  paid: number;
  cancelled: number;
  status: string;
  draw: string;
  ends: number;
  winner: number | null;
  won: number;
  winnerName: string;
  cover: number;
  phoneMask: string;
  cpfMask: string;
  ruleVersion: string;
  numbers: string;
  paymentState: string;
};
const unavailable = () => response({ error: "Pedido indisponível." }, 404);
export async function POST(req: Request) {
  try {
    const settings = env as Environment &
      Settings & { CHECKOUT_SECRET?: string };
    const secret = settings.CHECKOUT_SECRET,
      db = env.DB!,
      url = new URL(req.url);
    if (!permitted(settings) || !secret || secret.length < 32)
      return unavailable();
    const origin = req.headers.get("origin");
    if (
      req.headers.get("x-sortiva") !== "buyer" ||
      (origin && origin !== url.origin) ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return response({}, 403);
    const raw = await req.text();
    if (raw.length > 2048) return response({}, 413);
    const b = JSON.parse(raw) as Record<string, unknown>;
    if (
      !b ||
      typeof b.op !== "string" ||
      ![
        "request",
        "confirm",
        "logout",
        "list",
        "detail",
        "group",
        "verify",
        "cancel",
        "pdf",
      ].includes(b.op)
    )
      return response({}, 400);
    const sid = cookie(req, "sortiva_order"),
      v = cookie(req, "sortiva_verified");
    if (!sid && b.op !== "list") return expired();
    const device = await digest(sid || "");
    if (
      !(await throttle(
        db,
        "buyer-ip:" +
          (await mac(secret, req.headers.get("cf-connecting-ip") || "local")),
        360,
      ))
    )
      return response({ error: "Aguarde para tentar novamente." }, 429);
    if (!sid || !(await deviceValid(db, device, false))) {
      if (b.op !== "list") return expired();
      const id = randomToken();
      await deviceValid(db, await digest(id), true);
      const out = response({ login: true, expired: !!sid || !!v });
      if (v) setCookie(req, out, "sortiva_verified", "", 0);
      return setCookie(req, out, "sortiva_order", id, 2592000);
    }
    if (!(await throttle(db, "buyer-session:" + device, 90)))
      return response({ error: "Aguarde para tentar novamente." }, 429);
    if (["request", "confirm", "logout"].includes(b.op))
      return await authenticate(db, req, b, device, secret, settings);
    const identity = v ? await verified(db, device, v) : null;
    if (v && !identity)
      return setCookie(req, expired(), "sortiva_verified", "", 0);
    const list = b.op === "list",
      group = b.op === "group";
    if (
      !list &&
      (typeof b.code !== "string" || !/^SV-[A-F0-9]{16}$/.test(b.code))
    )
      return unavailable();
    await sweep(db);
    const scope = identity ? "o.participant=?" : "x.sessionHash=?";
    const filter = list
      ? ""
      : group
        ? " AND o.drawId=(SELECT drawId FROM numbered_orders JOIN order_details ON id=orderId WHERE code=?)"
        : " AND x.code=?";
    const args = [
      identity?.participant ?? device,
      ...(list ? [] : [String(b.code)]),
    ];
    const { results } = await db
      .prepare(
        `SELECT x.sessionHash,x.name,x.contact,x.code,x.quantity,x.unit,x.cpfMask,x.phoneMask,x.cancelled,x.ruleVersion,iif(${list ? 0 : 1},x.numbers,NULL) numbers,o.amount,o.created,o.expires,o.paid,o.status,l.slug,d.status draw,d.ends,pub.number winner,pub.label winnerName,iif(pub.buyer=o.participant AND pub.orderId=o.id,1,0) won,length(json_extract(d.config,'$.cover')) cover,json_remove(d.config,'$.cover','$.images','$.description','$.prizeDescription') cfg,f.state paymentState FROM numbered_orders o JOIN order_details x ON x.orderId=o.id JOIN numbered_draws d ON d.id=o.drawId JOIN numbered_links l ON l.drawId=d.id LEFT JOIN pix_control f ON f.orderId=o.id LEFT JOIN draw_official pub ON pub.drawId=d.id AND pub.published IS NOT NULL WHERE ${scope}${filter} ORDER BY o.created DESC,x.code`,
      )
      .bind(...args)
      .all<Row>();
    const rows: { code: string; [key: string]: unknown }[] = [];
    for (const r of results) {
      const contact = r.contact
        ? JSON.parse(await unseal(secret, r.contact))
        : null;
      if (
        identity &&
        (!contact ||
          (await mac(secret, "phone:" + contact.phone)) !== identity.recipient)
      )
        continue;
      const c = JSON.parse(r.cfg) as Config;
      const state = status(r.draw, c, r.ends, Date.now());
      const winner = state === "finished" ? r.winner : null;
      const item = {
        title: c.title,
        prize: c.prize,
        slug: r.slug,
        cover: r.cover ? "/api/publico/" + r.slug + "?imagem=0" : "",
        scheduled: c.scheduled,
        state,
        winner,
        won: !!r.won,
        winnerName: r.winnerName,
        ends: winner != null ? r.ends : null,
        width: String(c.first + c.count - 1).length,
        code: r.code,
        quantity: r.quantity,
        unit: r.unit,
        amount: r.amount,
        created: r.created,
        paid: r.paid,
        cancelled: r.cancelled,
        expires: r.expires,
        status:
          r.paymentState === "review" && r.status !== "refunded"
            ? "late"
            : r.status,
      };
      if (list) {
        rows.push({
          ...item,
        });
        continue;
      }
      const numbers = (JSON.parse(r.numbers) as number[]).sort((a, b) => a - b);
      if (group) {
        rows.push({ ...item, numbers: item.status === "paid" ? numbers : [] });
        continue;
      }
      if (b.op === "cancel" || b.op === "verify") {
        if (item.status !== "pending" || r.expires <= Date.now())
          return response({ error: "A reserva não está mais ativa." }, 409);
        const pix = provider(db, settings, url.hostname);
        if (!(await throttle(db, "buyer-check:" + device, 10)))
          return response(
            { error: "Aguarde antes de consultar novamente." },
            429,
          );
        if (
          pix &&
          (await checkCode(db, pix, r.code, r.sessionHash, b.op === "cancel"))
        )
          return response({ ok: true });
        if (b.op === "cancel" && !r.paymentState)
          return cancelOrder(db, r.code, r.sessionHash);
        return response(
          { error: "Consulta temporariamente indisponível." },
          503,
        );
      }
      const detail = {
        ...item,
        numbers,
        name: r.name,
        cpfMask: r.cpfMask,
        phoneMask: r.phoneMask,
        email: contact?.email
          ? contact.email.slice(0, 1) +
            "•••@" +
            contact.email.split("@")[1]?.slice(0, 1) +
            "•••"
          : null,
        rules: (await digest(c.rules)) === r.ruleVersion ? c.rules : null,
        instructions: winner !== null && r.won ? c.instructions : null,
      };
      if (b.op === "pdf") {
        if (item.status !== "paid" || !r.paid) return unavailable();
        const image = await db
          .prepare(
            "SELECT json_extract(d.config,'$.cover') AS image FROM numbered_draws d JOIN numbered_links l ON l.drawId=d.id WHERE l.slug=?",
          )
          .bind(r.slug)
          .first<string>("image");
        const { certificate } = await import("../../../certificate");
        const bytes = await certificate(detail, image);
        await db
          .prepare(
            "INSERT INTO buyer_access(device,action,at) VALUES(?,'certificate',?)",
          )
          .bind(device, Date.now())
          .run();
        return new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition":
              'attachment; filename="Sortiva-' + r.code + '.pdf"',
            "Cache-Control": "private, no-store",
          },
        });
      }
      return response({
        order: {
          ...detail,
          pix: item.status === "pending" ? await financial(db, r.code) : null,
        },
        now: Date.now(),
      });
    }
    if (!list && !rows.some((r) => r.code === b.code)) return unavailable();
    if (list && !identity && !rows.length) return response({ login: true });
    const name = results
      .find((r) => r.code === rows[0]?.code)
      ?.name.split(" ")[0];
    const paidRows = rows.filter((i) => i.status === "paid");
    const stats = {
      total: rows.length,
      paid: paidRows.length,
      quant: paidRows.reduce((n, i) => n + Number(i.quantity), 0),
      active: new Set(
        paidRows
          .filter((i) => !["finished", "cancelled"].includes(String(i.state)))
          .map((i) => i.slug),
      ).size,
      won: paidRows.filter((i) => i.won).length,
      results: paidRows.some((i) => i.winner != null),
      pending: rows.filter((i) => i.status === "pending").length,
    };
    const page = Number(b.page ?? 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000)
      return unavailable();
    const filtered = list
      ? rows.filter(
          (i) =>
            (!b.filter ||
              i.status === b.filter ||
              (b.filter === "done" &&
                ["expired", "cancelled", "refunded"].includes(
                  String(i.status),
                ))) &&
            (i.title + " " + i.code).toLowerCase().includes(
              String(b.q || "")
                .trim()
                .toLowerCase(),
            ) &&
            (!b.from ||
              Number(i.created) >= Date.parse(b.from + "T00:00:00-03:00")) &&
            (!b.to ||
              Number(i.created) <= Date.parse(b.to + "T23:59:59.999-03:00")),
        )
      : rows;
    if (list && b.sort === "old") filtered.reverse();
    const current = Math.min(
      page,
      Math.max(0, Math.ceil(filtered.length / 6) - 1),
    );
    return response({
      stats,
      count: filtered.length,
      current,
      items: list ? filtered.slice(current * 6, current * 6 + 6) : rows,
      name,
      verified: !!identity,
      now: Date.now(),
    });
  } catch (e) {
    return response(
      { error: "Não foi possível consultar agora. Tente novamente." },
      e instanceof SyntaxError ? 400 : 503,
    );
  }
}
