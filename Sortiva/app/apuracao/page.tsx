"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  AlertCircle,
  Tickets,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  Play,
  ArrowLeft,
  Download,
  Trophy,
} from "lucide-react";
import { money, states, type State } from "../numbered";
import { dateTime } from "../identity";
import { seal } from "../spin";
import Disc from "./disc";
import "./show.css";
export type Entry = { number: number; label: string; idx: number };
export type Prep = {
  meta: {
    title: string;
    prize: string;
    description: string;
    slug: string;
    state: State;
    first: number;
    count: number;
    cover: string;
    scheduled: string;
  };
  stats: Record<string, number>;
  slots: Entry[];
  checklist: [string, boolean][];
  ready: boolean;
  frozen: boolean;
  decided: boolean;
};
export type Pulse = {
  slots?: Entry[];
  ref: string;
  hash: string;
  commitment: string;
  total: number;
  people: number;
  selected: number;
  ends: number;
  now: number;
  target?: Entry;
  nonce?: string;
  published: number;
  revealed: number;
  frozen?: boolean;
};
type Person = {
  label: string;
  mask: string;
  numbers: string;
  qty: number;
  total: number;
};
export const pad = (p: Prep, n: number) =>
  String(n).padStart(String(p.meta.first + p.meta.count - 1).length, "0");
async function api(op: string, extra: object = {}, signal?: AbortSignal) {
  const id = new URLSearchParams(location.search).get("id");
  const r = await fetch("/api", {
    signal,
    method: "POST",
    headers: {
      "X-Admin-Key": "Bearer session",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action: "draw", id, op, ...extra }),
  });
  if (!r.ok) {
    if (r.status === 403)
      throw Error(
        "Acesse o painel com sua conta administrativa de homologação.",
      );
    throw Error(((await r.json()) as { error: string }).error);
  }
  return r;
}
async function save(op: string, extra: object = {}) {
  const link = document.createElement("a"),
    url = URL.createObjectURL(await (await api(op, extra)).blob());
  link.href = url;
  link.download = op === "pdf" ? "apuracao.pdf" : "participacoes.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Conexão indisponível";
function People({ prep }: { prep: Prep }) {
  const [q, search] = useState(""),
    [sort, order] = useState("qty"),
    [page, go] = useState(0),
    [rows, show] = useState<Person[]>([]),
    [count, total] = useState(0),
    [error, warn] = useState("");
  useEffect(() => {
    let live = true;
    const ctl = new AbortController(),
      hide = () => ctl.abort();
    window.addEventListener("pagehide", hide);
    const t = setTimeout(async () => {
      try {
        const d = (await (
          await api("people", { q, sort, page }, ctl.signal)
        ).json()) as {
          rows: Person[];
          count: number;
        };
        if (live) {
          show(d.rows);
          total(d.count);
          warn("");
        }
      } catch (e) {
        if (live) warn(message(e));
      }
    }, 250);
    return () => {
      live = false;
      hide();
      window.removeEventListener("pagehide", hide);
      clearTimeout(t);
    };
  }, [q, sort, page]);
  return (
    <div className="panel8 people8">
      <h2>Participações confirmadas</h2>
      <div className="tools8">
        <input
          aria-label="Pesquisar participante ou número"
          placeholder="Nome ou número"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
        <select
          aria-label="Ordenação"
          value={sort}
          onChange={(e) => {
            order(e.target.value);
            go(0);
          }}
        >
          <option value="qty">Mais participações</option>
          <option value="name">Nome</option>
        </select>
        <button
          onClick={() =>
            save("csv", { q, sort }).catch((e) => warn(message(e)))
          }
        >
          <Download />
          CSV
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="scroll8">
        <table>
          <thead>
            <tr>
              <th>Participante</th>
              <th>Identificação</th>
              <th>Quantidade</th>
              <th>Participação</th>
              <th>Números</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.label}</td>
                <td>{r.mask}</td>
                <td>{r.qty}</td>
                <td>
                  {(r.qty / r.total).toLocaleString("pt-BR", {
                    style: "percent",
                    maximumFractionDigits: 5,
                  })}
                </td>
                <td>
                  <details key={r.numbers}>
                    <summary>Consultar</summary>
                    <p>
                      {r.numbers
                        .split(",")
                        .map((n) => pad(prep, +n))
                        .join(" · ")}
                    </p>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tools8">
        <button disabled={page === 0} onClick={() => go(page - 1)}>
          Anterior
        </button>
        {count} compradores · Página {page + 1}
        <button
          disabled={(page + 1) * 10 >= count}
          onClick={() => go(page + 1)}
        >
          Próxima
        </button>
      </div>
    </div>
  );
}
export default function DrawPage() {
  const router = useRouter();
  const [prep, show] = useState<Prep>(),
    [run, update] = useState<Pulse>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [stage, present] = useState(false),
    [finished, finish] = useState(false),
    [replay, repeat] = useState(0),
    [volume, adjust] = useState(0.28),
    [sound, enable] = useState(false),
    [full, expand] = useState(false);
  const ctx = useRef<AudioContext | null>(null),
    gain = useRef(0),
    offset = useRef(0),
    playing = useRef(false),
    active = useRef(false);
  const tone = useCallback((hz: number, length = 0.06, delay = 0) => {
    try {
      const a = ctx.current;
      if (!a || gain.current === 0) return;
      const osc = a.createOscillator(),
        g = a.createGain(),
        t = a.currentTime + delay;
      osc.frequency.value = hz;
      g.gain.setValueAtTime(0.14 * gain.current, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(g);
      g.connect(a.destination);
      osc.start(t);
      osc.stop(t + length);
    } catch {}
  }, []);
  function audio(on: boolean, v = volume) {
    try {
      if (on) {
        ctx.current ??= new AudioContext();
        void ctx.current.resume().catch(() => enable(false));
      }
      gain.current = on ? v : 0;
      enable(on);
    } catch {
      enable(false);
    }
  }
  const sync = useCallback(
    async (op = "pulse", controller?: AbortController) => {
      const d = (await (await api(op, {}, controller?.signal)).json()) as Pulse;
      if (!d.ref) return;
      if (
        d.revealed &&
        (!d.target ||
          !d.nonce ||
          (await seal(
            d.ref,
            d.ends,
            d.hash,
            String(d.target.number),
            d.nonce,
          )) !== d.commitment)
      )
        throw Error("Integridade não confirmada. Consulte o administrador.");
      if (!active.current) {
        offset.current = d.now - Date.now();
        active.current = true;
        if (!d.revealed) {
          present(true);
          playing.current = true;
        } else finish(true);
      }
      if (d.slots)
        show((p) =>
          p
            ? { ...p, slots: d.slots!, stats: { ...p.stats, total: d.total } }
            : p,
        );
      update(d);
      warn("");
    },
    [],
  );
  const load = useCallback(async () => {
    const session = await fetch("/api", {
      method: "POST",
      headers: {
        "X-Admin-Key": "Bearer session",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "resume" }),
    });
    if (!session.ok)
      throw Error("Não foi possível consultar a sessão administrativa.");
    if (!((await session.json()) as { signed: boolean }).signed) {
      const id = new URLSearchParams(location.search).get("id");
      if (id && /^[a-z0-9-]{1,100}$/i.test(id))
        location.replace("/admin?apuracao=" + id);
      else location.replace("/admin");
      return;
    }
    const p = (await (await api("prepare")).json()) as Prep;
    show(p);
    warn("");
    if (p.decided) await sync();
  }, [sync]);
  useEffect(() => {
    const t = setTimeout(() => load().catch((e) => warn(message(e))), 0);
    const change = () => expand(!!document.fullscreenElement);
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !playing.current) present(false);
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", esc);
      void ctx.current?.close();
    };
  }, [load]);
  const running = !!run,
    published = run?.published,
    revealed = run?.revealed,
    ends = run?.ends ?? 0;
  useEffect(() => {
    if (busy || published || !prep || revealed) return;
    const controller = new AbortController();
    const abort = () => controller.abort();
    window.addEventListener("pagehide", abort);
    let stop = false,
      timer: ReturnType<typeof setTimeout>,
      pending = false;
    async function poll() {
      if (stop || pending || document.hidden) return;
      pending = true;
      try {
        if (!running) {
          const r = (await (
            await api("pulse", {}, controller.signal)
          ).json()) as Pulse;
          if (r.ref) await load();
        } else await sync("pulse", controller);
      } catch {
        if (!stop && !controller.signal.aborted)
          warn("Reconectando à apuração registrada…");
      } finally {
        pending = false;
        if (!stop && !controller.signal.aborted)
          timer = setTimeout(
            poll,
            !running || revealed
              ? 4000
              : ends - Date.now() - offset.current > 2600
                ? 900
                : 180,
          );
      }
    }
    timer = setTimeout(poll, running ? 400 : 2000);
    const online = () => {
      if (document.hidden) {
        clearTimeout(timer);
        return;
      }
      clearTimeout(timer);
      void poll();
    };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", online);
    return () => {
      stop = true;
      abort();
      window.removeEventListener("pagehide", abort);
      clearTimeout(timer);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", online);
    };
  }, [busy, running, published, revealed, ends, prep, load, sync]);
  async function action(op: string) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      if (op === "start") {
        if (
          !confirm(
            "Confirmar a apuração definitiva? Após o congelamento não será possível refazer a seleção.",
          )
        )
          return;
        await sync("start");
      } else if (op === "replay") {
        await sync(op);
        repeat(Date.now() + 18500);
        finish(false);
        playing.current = true;
        present(true);
      } else if (op === "pdf") await save(op);
      else if (op === "publish") {
        if (confirm("Publicar o resultado definitivo na página pública?"))
          await sync(op);
      } else await load();
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  const complete = useCallback(() => {
    playing.current = false;
    finish(true);
    tone(523, 0.28);
    tone(659, 0.3, 0.12);
    tone(784, 0.48, 0.24);
  }, [tone]);
  const back = (
    <a href="/admin">
      <ArrowLeft /> Painel
    </a>
  );
  if (!prep)
    return (
      <div className="show8">
        <div className="panel8">
          {back}
          <p>{error || "Conferindo participações…"}</p>
          {error && (
            <button onClick={() => location.reload()}>Tentar novamente</button>
          )}
        </div>
      </div>
    );
  const { meta: m, stats: s } = prep,
    publicUrl = "/sorteio/" + m.slug + "/resultado";
  const head = (
    <div className="bar8">
      <div className="logo8">
        <Tickets />
        Sortiva
      </div>
      {!stage && back}
      {stage && (
        <>
          <button
            aria-label={sound ? "Desativar som" : "Ativar som"}
            title={sound ? "Desativar som" : "Ativar som"}
            onClick={() => audio(!sound)}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <input
            aria-label="Volume"
            type="range"
            min="0"
            max="1"
            step=".05"
            value={volume}
            onChange={(e) => {
              adjust(+e.target.value);
              audio(true, +e.target.value);
            }}
          />
          {typeof document !== "undefined" && document.fullscreenEnabled && (
            <button
              aria-label="Tela cheia"
              onClick={() =>
                void (
                  full
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                ).catch(() => warn("Tela cheia indisponível."))
              }
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
          <button
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              if (!run || finished) present(false);
              else router.push("/admin");
            }}
          >
            Sair
          </button>
        </>
      )}
    </div>
  );
  const image = m.cover ? (
    <div
      className="prize8"
      role="img"
      aria-label={m.prize}
      style={{ backgroundImage: "url(" + m.cover + ")" }}
    />
  ) : (
    <Trophy />
  );
  const result =
    run?.revealed && run.target && finished ? (
      <div className="result8 panel8">
        {image}
        <small>{replay ? "REPRODUÇÃO · " : ""}TEMOS UM VENCEDOR!</small>
        <h1>{run.target.label}</h1>
        <div className="gold8">Nº {pad(prep, run.target.number)}</div>
        <h2>{m.prize}</h2>
        <p>Parabéns pela conquista!</p>
        <p>
          {dateTime(run.selected)} · {run.total} participações
        </p>
        <code>{run.ref}</code>
        {stage ? (
          <button
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              present(false);
            }}
          >
            Voltar à apuração
          </button>
        ) : (
          <>
            <div className="tools8">
              {run.published ? (
                <a href={publicUrl}>Ver resultado publicado</a>
              ) : (
                <button
                  className="purple"
                  disabled={busy}
                  onClick={() => action("publish")}
                >
                  Publicar resultado
                </button>
              )}
              <button disabled={busy} onClick={() => action("replay")}>
                Reproduzir sorteio
              </button>
              <button disabled={busy} onClick={() => action("pdf")}>
                <Download />
                Relatório PDF
              </button>
            </div>
            <details>
              <summary>Verificação de integridade</summary>
              <p>Compromisso · {run.commitment}</p>
              <p>Conjunto congelado · {run.hash}</p>
              <p>Referência verificada · {run.people} compradores</p>
            </details>
          </>
        )}
      </div>
    ) : null;
  return (
    <div className={"show8 " + (stage ? "live8" : "")}>
      {head}
      {error && <p role="alert">{error}</p>}
      {stage ? (
        <>
          <div className="title8">
            {replay > 0 && <strong>REPRODUÇÃO</strong>}
            {m.title} · {m.prize}
          </div>
          <Disc
            key={replay || run?.ref || "idle"}
            prep={prep}
            run={run}
            replay={replay}
            offset={offset}
            tone={tone}
            complete={complete}
          />
          {!run && (
            <button
              className="purple start8"
              disabled={busy}
              onClick={() => action("start")}
            >
              <Play />
              {busy ? "Congelando participações…" : "Iniciar sorteio"}
            </button>
          )}
          {result && <div className="curtain8">{result}</div>}
        </>
      ) : (
        <div className="wrap8">
          <small>HOMOLOGAÇÃO · SORTEIO POR NÚMEROS</small>
          <h1>{run ? "Resultado da apuração" : "Preparação do sorteio"}</h1>
          {result || (
            <>
              <div className="panel8 hero8">
                {image}
                <div>
                  <small>
                    {states[m.state]} · {m.scheduled.replace("T", " ")}
                  </small>
                  <h2>{m.title}</h2>
                  <p>
                    {m.prize} · {m.description}
                  </p>
                </div>
              </div>
              <div className="split8">
                <div className="panel8">
                  <h2>Resumo das vendas</h2>
                  {Object.entries({
                    "Números cadastrados": m.count,
                    Vendidos: s.sold,
                    Disponíveis: m.count - s.sold - s.blocked - s.reserved,
                    Reservados: s.reserved,
                    Bloqueados: s.blocked,
                    "Compradores únicos": s.people,
                    "Participações elegíveis": s.total,
                    "Pedidos pendentes": s.pending,
                    "Em análise ou inconsistentes": s.issues - s.pending,
                    "Arrecadação confirmada": money(s.gross),
                  }).map(([k, v]) => (
                    <div className="row8" key={k}>
                      {k}
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>
                <div className="panel8">
                  <h2>Conferência automática</h2>
                  {prep.checklist.map(([k, v]) => (
                    <div className={v ? "ok8" : "bad8"} key={k}>
                      {v ? <CheckCircle2 /> : <AlertCircle />}
                      {k}
                    </div>
                  ))}
                  {prep.ready ? (
                    <button className="purple" onClick={() => present(true)}>
                      <Play />
                      Modo apresentação
                    </button>
                  ) : prep.frozen ? (
                    <button disabled={busy} onClick={() => action("start")}>
                      Retomar apuração congelada
                    </button>
                  ) : (
                    <>
                      <p>
                        Consulte os pedidos e solicite a conciliação das
                        cobranças pendentes. Registros sem ficha, pagamentos
                        tardios ou devoluções parciais exigem análise.
                      </p>
                      <a
                        href={
                          "/admin?pedidos=" +
                          encodeURIComponent(
                            new URLSearchParams(location.search).get("id") ||
                              "",
                          )
                        }
                      >
                        Conferir pedidos
                      </a>
                    </>
                  )}
                  <button disabled={busy} onClick={() => action("prepare")}>
                    Atualizar conferência
                  </button>
                </div>
              </div>
            </>
          )}
          <People prep={prep} />
        </div>
      )}
    </div>
  );
}
