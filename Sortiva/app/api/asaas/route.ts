import { env } from "cloudflare:workers";
import { digest } from "../../spin";
import { provider, type Settings } from "../../payment-provider";
import { notifyPix } from "../../finance";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const s = env as Settings & { CHECKOUT_SECRET?: string };
  const p = provider(env.DB!, s, new URL(req.url).hostname);
  if (!p) return new Response(null, { status: 404 });
  const token =
    p.name === "mock" && s.CHECKOUT_SECRET
      ? await digest("local-pix:" + s.CHECKOUT_SECRET)
      : s.ASAAS_WEBHOOK_TOKEN;
  if (
    !token ||
    (await digest(req.headers.get("asaas-access-token") || "")) !==
      (await digest(token))
  )
    return new Response(null, { status: 403 });
  try {
    if (Number(req.headers.get("content-length")) > 512000)
      return new Response(null, { status: 413 });
    const b = (await req.json()) as {
      id: string;
      event: string;
      payment?: { id: string };
      account?: { id: string };
    };
    if (
      !b ||
      typeof b.id !== "string" ||
      !/^[-\w.:]{1,180}$/.test(b.id) ||
      typeof b.event !== "string" ||
      !/^PAYMENT_[A-Z_]{1,80}$/.test(b.event) ||
      typeof b.payment?.id !== "string" ||
      !/^[-\w]{1,120}$/.test(b.payment.id)
    )
      return new Response(null, { status: 400 });
    if (s.ASAAS_ACCOUNT_ID && s.ASAAS_ACCOUNT_ID !== b.account?.id)
      return new Response(null, { status: 403 });
    await notifyPix(env.DB!, p, b.id, b.event, b.payment.id);
    return Response.json({ ok: true });
  } catch (e) {
    return new Response(null, { status: e instanceof SyntaxError ? 400 : 503 });
  }
}
