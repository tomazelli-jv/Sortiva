import { mac, protect, response, throttle } from "./orders";
import { identify } from "./identity";
import { digest } from "./spin";
export type Environment = {
  SORTIVA_STAGE?: string;
  LOCAL_PIX?: string;
  OTP_PROVIDER?: string;
  OTP_TTL_SECONDS?: string;
};
export interface Messenger {
  channel: "whatsapp" | "email" | "sms";
  prepare(
    destination: string,
    code: string,
    request: string,
  ): Promise<string | null>;
}
export function messenger(
  settings: Environment,
  hostname: string,
  secret: string,
): Messenger | undefined {
  if (
    settings.OTP_PROVIDER !== "demo" ||
    settings.SORTIVA_STAGE !== "homologacao" ||
    settings.LOCAL_PIX !== "isolated-demo" ||
    !["localhost", "127.0.0.1"].includes(hostname)
  )
    return;
  return {
    channel: "whatsapp",
    prepare: (_, code, request) =>
      protect(secret, "demo-otp:" + request + ":" + code),
  };
}
export async function unseal(secret: string, cipher: string) {
  const bytes = Uint8Array.from(cipher.match(/../g) ?? [], (v) =>
    parseInt(v, 16),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("contact:" + secret),
    ),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    ),
  );
}
export const randomToken = () =>
  crypto.randomUUID().replaceAll("-", "") +
  crypto.randomUUID().replaceAll("-", "");
export const cookie = (req: Request, name: string) =>
  req.headers
    .get("cookie")
    ?.match(new RegExp("(?:^|;\\s*)" + name + "=([a-f0-9]{64})(?:;|$)"))?.[1];
export function setCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
  age: number,
) {
  res.headers.append(
    "Set-Cookie",
    name +
      "=" +
      value +
      "; Path=/api/pedidos" +
      (name === "sortiva_verified" ? "/area" : "") +
      "; HttpOnly; SameSite=Strict; Max-Age=" +
      age +
      (new URL(req.url).protocol === "https:" ? "; Secure" : ""),
  );
  return res;
}
export async function deviceValid(
  db: D1Database,
  hash: string,
  fresh: boolean,
) {
  const now = Date.now();
  if (!fresh) {
    const saved = await db
      .prepare(
        "SELECT expires,revoked FROM buyer_sessions WHERE hash=? AND participant IS NULL",
      )
      .bind(hash)
      .first<{ expires: number; revoked: number }>();
    if (saved) return !saved.revoked && saved.expires > now;
  }
  const age = 30 * 86400000;
  const created = fresh
    ? now
    : ((await db
        .prepare(
          "SELECT min(o.created) AS firstOrder FROM numbered_orders o JOIN order_details x ON x.orderId=o.id WHERE x.sessionHash=?",
        )
        .bind(hash)
        .first<number>("firstOrder")) ?? now);
  await db
    .prepare(
      "INSERT OR IGNORE INTO buyer_sessions(hash,device,expires) VALUES(?,?,?)",
    )
    .bind(hash, hash, created + age)
    .run();
  return created + age > now;
}
export type Identity = {
  participant: string;
  recipient: string;
  expires: number;
};
export async function verified(db: D1Database, device: string, token: string) {
  return db
    .prepare(
      "SELECT participant,recipient,expires FROM buyer_sessions WHERE hash=? AND device=? AND participant IS NOT NULL AND revoked IS NULL AND expires>?",
    )
    .bind(await digest(token), device, Date.now())
    .first<Identity>();
}
export const expired = () =>
  response({ error: "Sua sessão expirou. Acesse novamente." }, 401);
const blocked = () =>
  response(
    { error: "Muitas tentativas. Aguarde antes de tentar novamente." },
    429,
  );
export async function authenticate(
  db: D1Database,
  req: Request,
  b: Record<string, unknown>,
  device: string,
  secret: string,
  settings: Environment,
) {
  const now = Date.now();
  const audit = (action: string) =>
    db
      .prepare("INSERT INTO buyer_access(device,action,at) VALUES(?,?,?)")
      .bind(device, action, now);
  if (b.op === "logout") {
    await db.batch([
      db
        .prepare(
          "UPDATE buyer_sessions SET revoked=? WHERE device=? AND revoked IS NULL",
        )
        .bind(now, device),
      db.prepare("DELETE FROM buyer_otp WHERE device=?").bind(device),
      audit("logout"),
    ]);
    const out = response({ ok: true });
    setCookie(req, out, "sortiva_order", "", 0);
    return setCookie(req, out, "sortiva_verified", "", 0);
  }
  const channel = messenger(settings, new URL(req.url).hostname, secret);
  if (!channel)
    return response(
      { error: "Recuperação por código indisponível neste ambiente." },
      503,
    );
  const origin = await mac(
    secret,
    "ip:" + (req.headers.get("cf-connecting-ip") || "local"),
  );
  if (
    !(await throttle(db, "otp-ip:" + origin, 45, 600000)) ||
    !(await throttle(db, "otp-device:" + device, 20, 600000))
  )
    return blocked();
  if (b.op === "request") {
    if (
      typeof b.cpf !== "string" ||
      typeof b.phone !== "string" ||
      b.phone.length > 22 ||
      b.cpf.length > 16
    )
      return response({ error: "Confira os campos." }, 400);
    const { person, errors } = identify({ cpf: b.cpf, phone: b.phone });
    if (errors.cpf || errors.phone)
      return response({ error: errors.cpf || errors.phone }, 400);
    const participant = await mac(secret, "cpf:" + person.cpf),
      recipient = await mac(secret, "phone:" + person.phone),
      pair = await mac(secret, participant + recipient);
    if (
      !(await throttle(db, "otp-cpf:" + participant, 6, 3600000)) ||
      !(await throttle(db, "otp-phone:" + recipient, 6, 3600000))
    )
      return blocked();
    let n;
    do {
      n = crypto.getRandomValues(new Uint32Array(1))[0];
    } while (n >= 4294000000);
    const code = String(n % 1000000).padStart(6, "0"),
      request = crypto.randomUUID();
    const proof = await mac(
      secret,
      "otp:" + request + ":" + device + ":" + pair + ":" + code,
    );
    const ttl = Math.max(
      60,
      Math.min(600, Math.floor(Number(settings.OTP_TTL_SECONDS) || 300)),
    );
    const sealed = await channel.prepare(person.phone, code, request);
    const [saved] = await db.batch([
      db
        .prepare(
          `INSERT INTO buyer_otp(pair,request,device,participant,recipient,proof,issued,expires,sealed) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(pair) DO UPDATE SET request=excluded.request,device=excluded.device,proof=excluded.proof,issued=excluded.issued,expires=excluded.expires,sealed=excluded.sealed,attempts=0,used=NULL WHERE buyer_otp.issued<=excluded.issued-60000`,
        )
        .bind(
          pair,
          request,
          device,
          participant,
          recipient,
          proof,
          now,
          now + ttl * 1000,
          sealed,
        ),
      audit("requested"),
    ]);
    if (!saved.meta.changes)
      return response(
        { error: "Aguarde 60 segundos entre solicitações." },
        429,
      );
    return response({ request, ttl });
  }
  if (
    typeof b.request !== "string" ||
    !/^[a-f0-9-]{36}$/.test(b.request) ||
    typeof b.otp !== "string" ||
    !/^\d{6}$/.test(b.otp)
  )
    return response({ error: "Informe os seis dígitos." }, 400);
  const row = await db
    .prepare(
      "SELECT pair,expires,attempts,used FROM buyer_otp WHERE request=? AND device=?",
    )
    .bind(b.request, device)
    .first<{ pair: string; expires: number; attempts: number; used: string }>();
  const invalid = () =>
    response({ error: "Código inválido ou já utilizado." }, 400);
  if (!row || row.used) return invalid();
  if (row.expires <= now)
    return response({ error: "O código expirou. Solicite outro." }, 410);
  if (row.attempts >= 5) return blocked();
  const proof = await mac(
    secret,
    "otp:" + b.request + ":" + device + ":" + row.pair + ":" + b.otp,
  );
  const token = randomToken(),
    hash = await digest(token);
  const updated = await db
    .prepare(
      `UPDATE buyer_otp SET attempts=attempts+1,used=iif(proof=?1,?2,NULL),sealed=iif(proof=?1 OR attempts>=4,NULL,sealed) WHERE request=?3 AND device=?4 AND used IS NULL AND attempts<5 AND expires>?5 RETURNING used`,
    )
    .bind(proof, hash, b.request, device, Date.now())
    .first<{ used: string }>();
  if (updated?.used !== hash) {
    await audit("rejected").run();
    return invalid();
  }
  return setCookie(
    req,
    response({ ok: true }),
    "sortiva_verified",
    token,
    43200,
  );
}
