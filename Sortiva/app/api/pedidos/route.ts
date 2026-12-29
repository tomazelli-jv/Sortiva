import { deviceValid, setCookie } from "../../buyer-auth";
import { provider, type Settings } from "../../payment-provider";
import { reconcile } from "../../finance";
import { env } from "cloudflare:workers";
import { permitted } from "../../public-data";
import { digest } from "../../spin";
import { buyerOperation, response, sweep, throttle } from "../../orders";
export const dynamic = "force-dynamic";
const config = env as { CHECKOUT_SECRET?: string; SORTIVA_STAGE?: string };
export async function POST(req: Request) {
  if (!permitted(config)) return response({ error: "Indisponível." }, 404);
  try {
    const secret = config.CHECKOUT_SECRET;
    if (!secret || secret.length < 32)
      return response(
        { error: "Reservas temporariamente indisponíveis." },
        503,
      );
    const url = new URL(req.url);
    const origin = req.headers.get("origin");
    if (
      req.headers.get("x-sortiva") !== "checkout" ||
      (origin && new URL(origin).host !== url.host) ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return response({ error: "Origem inválida." }, 403);
    if (Number(req.headers.get("content-length")) > 1500000)
      return response({ error: "Dados muito grandes." }, 413);
    const b = (await req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!b || typeof b.op !== "string")
      return response({ error: "Dados inválidos." }, 400);
    const db = env.DB!;
    const pix = provider(db, env as Settings, url.hostname);
    if (
      (env as Settings).PAYMENT_PROVIDER === "asaas" &&
      !pix &&
      b.op === "reserve"
    )
      return response({ error: "Confira a configuração do Sandbox." }, 503);
    if (b.op === "maintenance") {
      if (
        req.headers.get("x-maintenance") !==
        (await digest("maintenance:" + secret))
      )
        return response({}, 403);
      await db.batch([
        db
          .prepare("DELETE FROM buyer_otp WHERE expires<?")
          .bind(Date.now() - 86400000),
        db
          .prepare("DELETE FROM buyer_access WHERE at<?")
          .bind(Date.now() - 30 * 86400000),
      ]);
      await reconcile(db, pix);
      await sweep(db, true);
      await db
        .prepare("insert into admin_log values(?,'maintenance')")
        .bind(Date.now())
        .run();
      return response({ ok: true });
    }
    const cookie = req.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)sortiva_order=([a-f0-9]{64})(?:;|$)/)?.[1];
    const sid =
      cookie ??
      crypto.randomUUID().replaceAll("-", "") +
        crypto.randomUUID().replaceAll("-", "");
    if (!cookie && b.op !== "recover")
      return response(
        { error: "Reabra o sorteio para iniciar uma sessão segura." },
        401,
      );
    const session = await digest(sid);
    const ip = req.headers.get("cf-connecting-ip") || "local";
    if (
      !(await throttle(
        db,
        "ip:" + (await digest(secret + ip)),
        ip === "local" || ip === "127.0.0.1" || ip === "::1" ? 1200 : 200,
      )) ||
      !(await throttle(db, "session:" + session, 100))
    )
      return response({ error: "Muitas tentativas. Aguarde um minuto." }, 429);
    if (!(await deviceValid(db, session, !cookie)))
      return setCookie(
        req,
        response({ error: "Sessão encerrada. Reabra o sorteio." }, 401),
        "sortiva_order",
        "",
        0,
      );
    let res: Response;
    try {
      res = await buyerOperation(db, b, session, secret, pix);
    } catch (e) {
      if (
        b.op !== "reserve" ||
        !(e instanceof Error) ||
        !/overloaded|busy|locked|reset|timeout|temporarily unavailable|network connection lost/i.test(
          e.message,
        )
      )
        throw e;
      await new Promise((resolve) =>
        setTimeout(resolve, 100 + crypto.getRandomValues(new Uint8Array(1))[0]),
      );
      res = await buyerOperation(db, b, session, secret, pix);
    }
    if (!cookie)
      res.headers.set(
        "Set-Cookie",
        "sortiva_order=" +
          sid +
          "; Path=/api/pedidos; HttpOnly; SameSite=Strict; Max-Age=2592000" +
          (url.protocol === "https:" ? "; Secure" : ""),
      );
    return res;
  } catch {
    return response(
      {
        error:
          "Não foi possível confirmar a operação. Tente novamente com a mesma seleção.",
      },
      503,
    );
  }
}
