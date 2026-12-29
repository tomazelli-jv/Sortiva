import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { Tickets } from "lucide-react";
import { permitted, consult } from "../../../public-data";
import { dateTime } from "../../../identity";
import { display } from "../../../public-model";
import "../../../apuracao/show.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Resultado · Sortiva",
  robots: { index: false, follow: false },
};
export default async function PublicResult({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!permitted(env as { SORTIVA_STAGE?: string })) notFound();
  const info = (await consult(env.DB!, slug))?.info;
  if (!info || info.winner == null) notFound();
  const r = await env
    .DB!.prepare(
      "select ref,selected,total,hash,commitment,nonce,ends,published from draw_official r join numbered_links l on l.drawId=r.drawId where l.slug=? and published is not null",
    )
    .bind(slug)
    .first<{
      ref: string;
      selected: number;
      total: number;
      hash: string;
      commitment: string;
      nonce: string;
      ends: number;
      published: number;
    }>();
  if (!r) notFound();
  return (
    <div className="show8">
      <div className="bar8">
        <div className="logo8">
          <Tickets />
          Sortiva
        </div>
        <a href={"/sorteio/" + slug}>Ver sorteio</a>
      </div>
      <div className="result8 panel8">
        <small>SORTEIO FINALIZADO · DEMONSTRAÇÃO</small>
        <h2>{info.title}</h2>
        {info.images[0] && (
          <div
            className="prize8"
            role="img"
            aria-label={info.prize}
            style={{ backgroundImage: "url(" + info.images[0] + ")" }}
          />
        )}
        <p>{info.prize}</p>
        <h1>{info.winnerName}</h1>
        <div className="gold8">Nº {display(info, info.winner)}</div>
        <p>
          {r.total.toLocaleString("pt-BR")} participações ·{" "}
          {dateTime(r.selected)}
        </p>
        <code>{r.ref}</code>
        <details>
          <summary>Verificar resultado</summary>
          <p>Publicação · {dateTime(r.published)}</p>
          <p>Conjunto congelado · {r.hash}</p>
          <p>Compromisso SHA-256 · {r.commitment}</p>
          <p>
            Dados para verificar o compromisso com SHA-256 sobre este JSON em
            UTF-8
          </p>
          <code>
            {JSON.stringify([
              "sortiva-v1",
              r.ref,
              r.ends,
              r.hash,
              String(info.winner),
              r.nonce,
            ])}
          </code>
          <p>
            O compromisso vincula o número ao registro. Ele não comprova por si
            só a origem da aleatoriedade.
          </p>
        </details>
      </div>
    </div>
  );
}
