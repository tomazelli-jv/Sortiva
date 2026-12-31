import { digest } from "./spin";
import { throttle } from "./orders";
export async function authorize(
  req: Request,
  db: D1Database,
  action: string,
  env: {
    ADMIN_SHA256?: string;
    ADMIN_PRODUCTION_SHA256?: string;
    SORTIVA_STAGE?: string;
  },
) {
  const url = new URL(req.url),
    origin = req.headers.get("origin"),
    header = req.headers.get("x-admin-key") || "",
    now = Date.now();
  const local =
    (!env.SORTIVA_STAGE &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) ||
    env.SORTIVA_STAGE === "homologacao";
  const key = local ? env.ADMIN_SHA256 : env.ADMIN_PRODUCTION_SHA256;
  const reply = (info: object, status: number, cookie?: string) =>
    Response.json(info, {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        ...(cookie
          ? {
              "Set-Cookie":
                "sortiva_admin=" +
                cookie +
                "; HttpOnly; SameSite=Strict; Path=/api; Max-Age=" +
                (cookie === "-" ? 0 : 28800) +
                (url.protocol === "https:" ? "; Secure" : ""),
            }
          : {}),
      },
    });
  const deny = () =>
    reply({ error: "Senha incorreta ou sessão expirada." }, 403);
  if (
    !key ||
    (!local &&
      (env.SORTIVA_STAGE !== "production" ||
        url.protocol !== "https:" ||
        !!env.ADMIN_SHA256)) ||
    !/^[a-f0-9]{64}$/.test(key) ||
    (origin && origin !== url.origin) ||
    !header.startsWith("Bearer ")
  )
    return deny();
  const login = action === "login",
    token = login
      ? crypto.randomUUID() + crypto.randomUUID()
      : req.headers
          .get("cookie")
          ?.match(/(?:^|;\s*)sortiva_admin=([a-f0-9-]{72})(?:;|$)/)?.[1];
  const log = db.prepare("INSERT INTO admin_log VALUES(?,?)").bind(now, action);
  if (
    login &&
    (!(await throttle(
      db,
      "admin:" + (req.headers.get("cf-connecting-ip") || "local"),
      30,
    )) ||
      (await digest(header.slice(7))) !== key)
  )
    return deny();
  if (!token)
    return action === "resume" ? reply({ signed: false }, 200) : deny();
  const hash = await digest(key + token);
  if (login) {
    await db.batch([
      db.prepare("DELETE FROM admin_sessions WHERE expires<=?").bind(now),
      db
        .prepare("INSERT INTO admin_sessions VALUES(?,?)")
        .bind(hash, now + 28800000),
      log,
    ]);
    return reply(
      {
        numbered:
          env.SORTIVA_STAGE === "homologacao" ||
          (!env.SORTIVA_STAGE && import.meta.env.DEV),
      },
      200,
      token,
    );
  }
  if (
    header !== "Bearer session" ||
    !(await db
      .prepare("SELECT 1 FROM admin_sessions WHERE token=? AND expires>?")
      .bind(hash, now)
      .first())
  )
    return action === "resume" ? reply({ signed: false }, 200) : deny();
  if (action === "logout") {
    await db.batch([
      db.prepare("DELETE FROM admin_sessions WHERE token=?").bind(hash),
      log,
    ]);
    return reply({ ok: true }, 200, "-");
  }
  if (["create", "remove", "start", "numbered"].includes(action))
    await log.run();
}
