import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { consult, permitted } from "../../public-data";
import Storefront from "../../storefront";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string) =>
  permitted(env as { SORTIVA_STAGE?: string })
    ? (await consult(env.DB!, slug))?.info
    : null,
);
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) return { title: "Sorteio indisponível" };
  const h = await headers();
  const host = h.get("host") || "localhost";
  const origin =
    (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https") +
    "://" +
    host;
  const title = data.title + " | Sortiva",
    description = data.description.slice(0, 180);
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      title,
      description,
      url: origin + "/sorteio/" + slug,
      images: data.images.map((src) => origin + src),
    },
  };
}
export default async function PublicDraw({ params }: Props) {
  const { slug } = await params;
  const info = await load(slug);
  if (!info) notFound();
  const contact = await env
    .DB!.prepare(
      "select json_extract(settings,'$.organizer') organizer,json_extract(settings,'$.logo') logo,json_extract(settings,'$.phone') phone,json_extract(settings,'$.email') email,json_extract(settings,'$.contact') contact from admin_config where id=1",
    )
    .first<Record<string, string>>();
  return (
    <>
      <Storefront key={slug} initial={info} slug={slug} />
      {contact && (
        <footer
          style={{
            maxWidth: 980,
            margin: "24px auto",
            padding: "20px 20px 140px",
            overflowWrap: "anywhere",
          }}
        >
          {contact.logo && (
            <div
              role="img"
              aria-label={contact.organizer}
              style={{
                width: 80,
                height: 80,
                backgroundSize: "contain",
                backgroundRepeat: "no-repeat",
                backgroundImage: "url(" + JSON.stringify(contact.logo) + ")",
              }}
            />
          )}
          {[contact.organizer, contact.contact, contact.phone, contact.email]
            .filter(Boolean)
            .join(" · ")}
        </footer>
      )}
    </>
  );
}
