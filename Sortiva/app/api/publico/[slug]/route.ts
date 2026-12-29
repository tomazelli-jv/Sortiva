import { env } from "cloudflare:workers";
import { consult, permitted, picture } from "../../../public-data";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string }> };
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const missing = () => json({ error: "Sorteio indisponível." }, 404);
export async function GET(req: Request, { params }: Context) {
  if (!permitted(env as { SORTIVA_STAGE?: string })) return missing();
  const { slug } = await params;
  const query = new URL(req.url).searchParams;
  if (query.size) {
    const i = query.get("imagem");
    if (query.size !== 1 || i === null || !/^\d$/.test(i)) return missing();
    const src = await picture(env.DB!, slug, Number(i));
    if (!src?.startsWith("data:image/jpeg;base64,")) return missing();
    return new Response(
      Uint8Array.from(atob(src.split(",")[1]), (x) => x.charCodeAt(0)),
      {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, max-age=60",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }
  const data = await consult(env.DB!, slug);
  return data ? json(data.info) : missing();
}
export async function POST(req: Request, { params }: Context) {
  if (!permitted(env as { SORTIVA_STAGE?: string })) return missing();
  const { slug } = await params;
  if (Number(req.headers.get("Content-Length")) > 12000000)
    return json({ error: "Seleção muito grande." }, 413);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return json({ error: "Consulta inválida." }, 400);
  const data = await consult(
    env.DB!,
    slug,
    body as import("../../../public-model").Browse,
  );
  return data ? json(data, data.error ? 400 : 200) : missing();
}
