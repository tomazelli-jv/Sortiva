"use client";

import Image from "next/image";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Tickets,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Search,
  ShieldCheck,
  Copy,
  Download,
  Printer,
  Ticket,
  CheckCircle2,
  Trophy,
  Clock3,
  Layers,
  ArrowRight,
  SlidersHorizontal,
  LockKeyhole,
} from "lucide-react";
import {
  type Order,
  clock,
  cpfMask,
  phoneMask,
  dateTime,
  orderStates,
} from "../identity";
import { states, type State, money } from "../numbered";
import { Pix } from "../pix";
import "../checkout.css";
import "./buyer.css";
type Item = Order & {
  state: State;
  title: string;
  prize: string;
  scheduled: string;
  slug: string;
  cover: string;
  width: number;
  winner: number | null;
  won?: boolean;
  winnerName?: string;
  ends: number;
  email?: string;
  rules: string;
  instructions?: string;
};
type Result = {
  stats: {
    total: number;
    paid: number;
    quant: number;
    active: number;
    won: number;
    results: boolean;
    pending: number;
  };
  current: number;
  count: number;
  login?: boolean;
  expired?: boolean;
  name?: string;
  verified?: boolean;
  items: Item[];
  order: Item;
  now: number;
  request: string;
  ttl: number;
  error?: string;
};
const path = "/api/pedidos/area";
const post = (body: object) =>
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Sortiva": "buyer" },
    cache: "no-store",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(16000),
  });
async function api(body: object): Promise<Result> {
  let res = await post(body);
  if (
    res.status === 503 &&
    ["list", "detail", "group"].includes(String((body as { op?: string }).op))
  ) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    res = await post(body);
  }
  const data = (await res.json()) as Result;
  if (!res.ok)
    throw new Error(
      res.status === 401
        ? "expired"
        : data.error || "Não foi possível consultar agora.",
    );
  return data;
}
const message = (e: unknown) =>
  e instanceof Error &&
  !(e instanceof TypeError) &&
  !(e instanceof DOMException)
    ? e.message
    : "Falha de conexão. Tente novamente.";
const pad = (o: Item, n: number) => String(n).padStart(o.width, "0");
const schedule = (s: string) =>
  s.slice(0, 10).split("-").reverse().join("/") + " às " + s.slice(11, 16);
const notice = {
  expired:
    "Esta reserva expirou. Você pode escolher novos números disponíveis.",
  cancelled: "Reserva cancelada. Estes números foram liberados.",
  refunded: "Pagamento reembolsado. Este pedido não está ativo.",
  late: "Seu pagamento está em análise. Aguarde a atualização antes de tentar novamente.",
  pending: "Seus números estão reservados temporariamente.",
  paid: "Participação confirmada.",
};
function Photo({ o }: { o: Item }) {
  return o.cover ? (
    <Image unoptimized width={110} height={104} src={o.cover} alt={o.prize} />
  ) : (
    <Ticket />
  );
}
function Login({ success, back }: { success: () => void; back?: () => void }) {
  const [cpf, setCpf] = useState(""),
    [phone, setPhone] = useState(""),
    [key, request] = useState(""),
    [code, type] = useState(""),
    [left, tick] = useState(0),
    [busy, wait] = useState(false),
    [err, warn] = useState(""),
    [ttl, minutes] = useState(5);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => {
    if (!key) return;
    inputs.current[0]?.focus();
    const until = performance.now() + 60000;
    const t = setInterval(
      () => tick(Math.max(0, Math.ceil((until - performance.now()) / 1000))),
      1000,
    );
    return () => clearInterval(t);
  }, [key]);
  async function send(confirm = false) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const r = await api(
        confirm
          ? { op: "confirm", request: key, otp: code }
          : { op: "request", cpf, phone },
      );
      if (confirm) success();
      else {
        request(r.request);
        minutes(Math.ceil(r.ttl / 60));
        type("");
        tick(60);
      }
    } catch (e) {
      warn(
        message(e) === "expired"
          ? "Sessão expirada. Reabra a página."
          : message(e),
      );
    } finally {
      wait(false);
    }
  }
  function fill(i: number, v: string) {
    const d = v.replace(/\D/g, "").slice(0, 6);
    const next =
      d.length === 6
        ? d
        : (code.slice(0, i) + d + code.slice(i + 1)).slice(0, 6);
    type(next);
    inputs.current[Math.min(next.length, i + d.length, 5)]?.focus();
  }
  return (
    <form
      className="access"
      onSubmit={(e) => {
        e.preventDefault();
        void send(!!key);
      }}
    >
      <div className="crest">
        <ShieldCheck size={30} />
      </div>
      <h1>{key ? "Confirme seu acesso" : "Meus números"}</h1>
      {!key ? (
        <>
          <p>
            Consulte suas compras e acompanhe os sorteios com o CPF e o WhatsApp
            usados na reserva.
          </p>
          <label>
            CPF
            <input
              required
              name="cpf"
              autoComplete="off"
              inputMode="numeric"
              placeholder="000.000.000-00"
              value={cpf}
              onChange={(e) => setCpf(cpfMask(e.target.value))}
            />
          </label>
          <label>
            WhatsApp com DDD
            <input
              required
              name="phone"
              autoComplete="tel"
              inputMode="numeric"
              placeholder="(00) 00000-0000"
              value={phone}
              onChange={(e) => setPhone(phoneMask(e.target.value))}
            />
          </label>
        </>
      ) : (
        <>
          <p>
            Informe os seis dígitos para o WhatsApp final {phone.slice(-4)}. O
            código vale por {ttl} minutos.
          </p>
          <div className="digits">
            {Array.from({ length: 6 }, (_, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputs.current[i] = el;
                }}
                aria-label={"Dígito " + (i + 1)}
                autoComplete={i === 0 ? "one-time-code" : "off"}
                inputMode="numeric"
                value={code[i] || ""}
                onFocus={(e) => e.target.select()}
                onChange={(e) => fill(i, e.target.value)}
                onPaste={(e) => {
                  e.preventDefault();
                  fill(i, e.clipboardData.getData("text"));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Backspace") {
                    e.preventDefault();
                    const at = code[i] ? i : Math.max(0, i - 1);
                    type(code.slice(0, at));
                    inputs.current[at]?.focus();
                  }
                  if (e.key === "ArrowLeft") inputs.current[i - 1]?.focus();
                  if (e.key === "ArrowRight") inputs.current[i + 1]?.focus();
                }}
              />
            ))}
          </div>
        </>
      )}
      {err && <p role="alert">{err}</p>}
      <button
        className="primary"
        disabled={busy || (!!key && code.length !== 6)}
      >
        {busy ? "Aguarde…" : key ? "Confirmar código" : "Receber código"}
        <ArrowRight />
      </button>
      {key && (
        <button type="button" disabled={!!left || busy} onClick={() => send()}>
          Reenviar código {left ? clock(left * 1000) : ""}
        </button>
      )}
      {(key || back) && (
        <button
          type="button"
          onClick={() => {
            if (key) {
              request("");
              type("");
              warn("");
            } else back?.();
          }}
        >
          Voltar
        </button>
      )}
      <small>
        <LockKeyhole />
        Ambiente de testes · Nenhuma mensagem real será enviada.
      </small>
    </form>
  );
}
function Numbers({ o }: { o: Item }) {
  const [search, set] = useState(""),
    [page, go] = useState(0),
    [more, expand] = useState(false),
    [copied, copy] = useState(false),
    [fallback, reveal] = useState("");
  const all = o.numbers.map((n) => pad(o, n)),
    shown = search ? all.filter((n) => Number(n) === Number(search)) : all,
    size = more ? 120 : 24;
  return (
    <section className="box numberBox">
      <h2>Meus números · {all.length}</h2>
      <p>
        {o.status === "paid"
          ? "Adquiridos"
          : o.status === "pending"
            ? "Reservados"
            : o.status === "late"
              ? "Em análise"
              : "Histórico do pedido"}
      </p>
      <div className="tools">
        <input
          aria-label="Pesquisar número"
          type="search"
          inputMode="numeric"
          placeholder="Pesquisar número"
          value={search}
          onChange={(e) => {
            set(e.target.value.replace(/\D/g, ""));
            go(0);
          }}
        />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(all.join(", "));
              copy(true);
            } catch {
              reveal(all.join(", "));
            }
          }}
        >
          <Copy />
          {copied ? "Copiados!" : "Copiar todos"}
        </button>
        <button
          onClick={() => {
            expand(!more);
            go(0);
          }}
        >
          {more ? "Recolher" : "Expandir"}
        </button>
      </div>
      {fallback && (
        <textarea
          readOnly
          value={fallback}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className={"chips " + o.status}>
        {shown.slice(page * size, (page + 1) * size).map((n) => (
          <span
            key={n}
            className={o.won && o.winner === Number(n) ? "winner" : ""}
          >
            {n}
          </span>
        ))}
      </div>
      {!shown.length && <p>Nenhum número encontrado.</p>}
      <Pager page={page} go={go} total={Math.ceil(shown.length / size)} />
    </section>
  );
}
function Pager({
  page,
  total,
  go,
}: {
  page: number;
  total: number;
  go: (n: number) => void;
}) {
  return total > 1 ? (
    <div className="pager6">
      <button
        aria-label="Anterior"
        disabled={!page}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft />
      </button>
      {page + 1} / {total}
      <button
        aria-label="Próxima"
        disabled={page + 1 >= total}
        onClick={() => go(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  ) : null;
}
function ResultBox({ o }: { o: Item }) {
  const won = o.won;
  return (
    <section id="result" className={"box " + (won ? "won" : "")}>
      <h2>
        <Trophy />
        {won ? "Você foi contemplado!" : "Resultado"}
      </h2>
      {o.winner != null ? (
        <>
          <p>
            {o.prize} · {dateTime(o.ends)}
          </p>
          <strong>Número vencedor · {pad(o, o.winner)}</strong>
          <p>
            {won ? "Você é o vencedor." : "Ganhador · " + o.winnerName}
            <br />
            <a
              style={{ color: "#cbb2ff" }}
              href={"/sorteio/" + o.slug + "/resultado"}
            >
              Ver resultado completo
            </a>
          </p>
          <p>
            {won
              ? o.instructions || "Aguarde o contato do organizador."
              : o.status === "paid"
                ? "Seus números não foram contemplados."
                : "Pedido sem participação confirmada."}
          </p>
        </>
      ) : (
        <p>Nenhum resultado publicado.</p>
      )}
    </section>
  );
}
function Proof({ o }: { o: Item }) {
  const [err, warn] = useState("");
  async function download() {
    try {
      const r = await post({ op: "pdf", code: o.code });
      if (!r.ok) throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await r.blob());
      link.download = "Sortiva-" + o.code + ".pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 15000);
    } catch {
      warn("Não foi possível baixar. Confira sua sessão.");
    }
  }
  return (
    <section className="box proof">
      <h2>
        <Tickets />
        Sortiva
      </h2>
      <h1>Comprovante de participação</h1>
      <strong>DOCUMENTO DE TESTE · SEM VALIDADE FINANCEIRA</strong>
      <Photo o={o} />
      <h2>{o.title}</h2>
      <p>
        {o.name} · {o.cpfMask}
      </p>
      <p>
        {o.code} · {money(o.amount)}
      </p>
      <p>
        Pagamento confirmado em {dateTime(o.paid!)} · Participação confirmada
      </p>
      <p>Sorteio previsto para {schedule(o.scheduled)}</p>
      <h3>{o.quantity} números adquiridos</h3>
      <p>{o.numbers.map((n) => pad(o, n)).join(" · ")}</p>
      <div className="tools">
        <button className="primary" onClick={download}>
          <Download />
          Baixar PDF
        </button>
        <button onClick={() => window.print()}>
          <Printer />
          Imprimir
        </button>
      </div>
      {err && <p role="alert">{err}</p>}
    </section>
  );
}
type View =
  "list" | "detail" | "group" | "proof" | "numbers" | "payment" | "result";
export default function Buyer() {
  const [data, show] = useState<Result>(),
    [login, access] = useState(false),
    [view, open] = useState<View>("list"),
    [o, select] = useState<Item>(),
    [group, grouped] = useState<Item[]>([]),
    [err, warn] = useState(""),
    [busy, wait] = useState(false),
    [ms, tick] = useState(0);
  const [filter, choose] = useState(""),
    [q, search] = useState(""),
    [from, start] = useState(""),
    [to, end] = useState(""),
    [sort, order] = useState("new"),
    [page, go] = useState(0);
  const seq = useRef(0),
    deadline = useRef(0);
  const load = useCallback(
    async (v: View = "list", code?: string, auto = false) => {
      const version = ++seq.current;
      if (!auto) wait(true);
      try {
        const read = () =>
          api({
            op: v === "list" ? "list" : v === "group" ? "group" : "detail",
            code,
            ...(v === "list" ? { filter, q, from, to, sort, page } : {}),
          });
        const r =
          !code && navigator.locks
            ? await navigator.locks.request("sortiva-session", read)
            : await read();
        if (version !== seq.current) return;
        warn(r.expired ? "Sua sessão expirou. Acesse novamente." : "");
        if (v === "list") {
          show(r);
          access(!!r.login);
          select(undefined);
          grouped([]);
        } else if (v === "group") {
          grouped(r.items);
          select(r.items.find((x) => x.code === code));
        } else {
          select(r.order);
          const delta = Math.max(0, r.order.expires - r.now);
          deadline.current = Math.min(
            auto ? deadline.current : Infinity,
            performance.now() + delta,
          );
          tick(Math.max(0, deadline.current - performance.now()));
        }
        open(v);
        if (!auto) window.scrollTo(0, 0);
      } catch (e) {
        if (version !== seq.current) return;
        if (message(e) === "expired") {
          if (v !== "list") await post({ op: "list" }).catch(() => null);
          show(undefined);
          select(undefined);
          grouped([]);
          access(true);
          open("list");
          warn("Sua sessão expirou. Acesse novamente.");
        } else warn(message(e));
      } finally {
        if (version === seq.current) wait(false);
      }
    },
    [filter, q, from, to, sort, page],
  );
  useEffect(() => {
    const t = setTimeout(() => load(), 180);
    return () => clearTimeout(t);
  }, [load]);
  const code = o?.code,
    pending = o?.status === "pending" || o?.status === "late";
  useEffect(() => {
    if (login || !data) return;
    const sync = () => {
      if (!document.hidden) void load(view, code, true);
    };
    const timer = setInterval(sync, pending && view !== "group" ? 4000 : 30000);
    const seconds = setInterval(() => {
      if (pending) tick(Math.max(0, deadline.current - performance.now()));
    }, 1000);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      clearInterval(seconds);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [view, code, pending, login, load, data]);
  async function logout() {
    ++seq.current;
    try {
      await api({ op: "logout" });
      show(undefined);
      select(undefined);
      grouped([]);
      open("list");
      search("");
      choose("");
      go(0);
      start("");
      end("");
      access(true);
      await load();
    } catch {
      warn("Falha ao sair. Tente novamente.");
    }
  }
  const items = data?.items || [],
    current = data?.current || 0,
    stats = data?.stats;
  const consolidated = Array.from(
    new Set(group.filter((i) => i.status === "paid").flatMap((i) => i.numbers)),
  ).sort((a, b) => a - b);
  async function cancel(i: Item) {
    if (
      !confirm(
        "Cancelar a reserva? Os números serão liberados após a verificação do pagamento.",
      )
    )
      return;
    try {
      await api({ op: "cancel", code: i.code });
      await load(view, code);
    } catch (e) {
      warn(message(e));
    }
  }
  function actions(i: Item) {
    return (
      <div className="tools">
        <button className="primary" onClick={() => load("detail", i.code)}>
          Ver detalhes
          <ChevronRight />
        </button>
        {i.status === "paid" && (
          <button onClick={() => load("numbers", i.code)}>
            Ver meus números
          </button>
        )}
        {i.status === "pending" && (
          <>
            <button onClick={() => load("payment", i.code)}>
              Continuar pagamento
            </button>
            <button onClick={() => cancel(i)}>Cancelar reserva</button>
          </>
        )}
        <button onClick={() => load("group", i.code)}>
          <Layers />
          Por sorteio
        </button>
        {i.winner != null ? (
          <button onClick={() => load("result", i.code)}>Ver resultado</button>
        ) : (
          <a href={"/sorteio/" + i.slug}>Acompanhar sorteio</a>
        )}
      </div>
    );
  }
  return (
    <div className="buyer">
      <header>
        <div className="bw">
          <form action="/" method="get">
            <button
              className="brand6"
              type="submit"
              aria-label="Sortiva · Início"
            >
              <Tickets />
              Sortiva
            </button>
          </form>
          {data && !login && (
            <button onClick={logout}>
              <LogOut />
              Sair
            </button>
          )}
        </div>
      </header>
      <main className="bw" aria-busy={busy}>
        {err && (
          <div className="alert" role="alert">
            {err}
            <button onClick={() => load(view, code)}>Tentar novamente</button>
          </div>
        )}
        {login ? (
          <Login
            success={() => {
              go(0);
              choose("");
              search("");
              start("");
              end("");
              void load();
            }}
            back={data?.items ? () => access(false) : undefined}
          />
        ) : !data ? (
          <div className="loading" aria-label="Carregando" />
        ) : view === "list" ? (
          <>
            <div className="intro">
              <div>
                <p>
                  {data.name ? "Olá, " + data.name + "!" : "Área do comprador"}
                </p>
                <h1>Meus números</h1>
              </div>
              {!data.verified && (
                <button onClick={() => access(true)}>
                  <ShieldCheck />
                  Recuperar outras compras
                </button>
              )}
            </div>
            <section className="stats6">
              {[
                ["Confirmadas", stats?.paid || 0],
                ["Números adquiridos", stats?.quant || 0],
                ["Sorteios ativos", stats?.active || 0],
                ...(stats?.results ? [["Premiações", stats.won]] : []),
                ["Aguardando", stats?.pending || 0],
              ].map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <strong>{v}</strong>
                </div>
              ))}
            </section>
            <div className="tabs6">
              {[
                ["", "Todas as compras"],
                ["pending", "Aguardando pagamento"],
                ["paid", "Confirmadas"],
                ["done", "Finalizadas"],
              ].map(([v, label]) => (
                <button
                  key={v}
                  aria-pressed={filter === v}
                  onClick={() => {
                    choose(v);
                    go(0);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="filters6">
              <div>
                <Search />
                <input
                  type="search"
                  aria-label="Pesquisar compras"
                  placeholder="Sorteio ou código"
                  value={q}
                  onChange={(e) => {
                    search(e.target.value);
                    go(0);
                  }}
                />
              </div>
              <select
                aria-label="Situação"
                value={filter}
                onChange={(e) => {
                  choose(e.target.value);
                  go(0);
                }}
              >
                <option value="">Todas as situações</option>
                {Object.entries(orderStates).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
                <option value="done">Finalizadas</option>
              </select>
              <select
                aria-label="Ordenar"
                value={sort}
                onChange={(e) => {
                  order(e.target.value);
                  go(0);
                }}
              >
                <option value="new">Mais recentes</option>
                <option value="old">Mais antigos</option>
              </select>
              <details>
                <summary>
                  <SlidersHorizontal />
                  Período
                </summary>
                <label>
                  De
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => {
                      start(e.target.value);
                      go(0);
                    }}
                  />
                </label>
                <label>
                  Até
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => {
                      end(e.target.value);
                      go(0);
                    }}
                  />
                </label>
              </details>
            </div>
            {!items.length && (
              <div className="box empty6">
                <Ticket />
                <h2>
                  {!stats?.total
                    ? "Você ainda não possui participações confirmadas."
                    : filter === "pending" && !q && !from && !to
                      ? "Nenhum pagamento pendente."
                      : "Nenhum pedido corresponde aos filtros."}
                </h2>
                <button
                  onClick={() => {
                    search("");
                    choose("");
                    start("");
                    end("");
                  }}
                >
                  Limpar filtros
                </button>
              </div>
            )}
            <div className="cards6">
              {items.map((i) => (
                <section key={i.code} className="box card6">
                  <div className="prize6">
                    <Photo o={i} />
                    <div>
                      <span className={"tag " + i.status}>
                        {orderStates[i.status]}
                      </span>
                      <h2>{i.title}</h2>
                      <p>{i.code}</p>
                    </div>
                  </div>
                  <div className="line6">
                    <strong>
                      {i.quantity} {i.quantity === 1 ? "número" : "números"}
                    </strong>
                    <strong>{money(i.amount)}</strong>
                  </div>
                  <p>Compra em {dateTime(i.created)}</p>
                  <p>
                    {states[i.state]} · {schedule(i.scheduled)}
                  </p>
                  {actions(i)}
                </section>
              ))}
            </div>
            <Pager
              page={current}
              total={Math.ceil((data?.count || 0) / 6)}
              go={(n) => {
                go(n);
                window.scrollTo(0, 0);
              }}
            />
          </>
        ) : (
          o && (
            <>
              <button className="back6" onClick={() => load()}>
                <ChevronLeft />
                Voltar às compras
              </button>
              {view === "proof" && o.status === "paid" ? (
                <Proof o={o} />
              ) : (
                <>
                  <div className="box prize6">
                    <Photo o={o} />
                    <div>
                      <span className={"tag " + o.status}>
                        {view === "group"
                          ? states[o.state]
                          : orderStates[o.status]}
                      </span>
                      <h1>{o.title}</h1>
                      <p>
                        {view === "group"
                          ? "Participações neste sorteio"
                          : o.code}{" "}
                        · {schedule(o.scheduled)}
                      </p>
                    </div>
                  </div>
                  {view === "group" ? (
                    <>
                      <section className="box">
                        <h2>Total adquirido · {consolidated.length}</h2>
                        {group.map((i) => (
                          <button
                            key={i.code}
                            className="group6"
                            onClick={() => load("detail", i.code)}
                          >
                            {i.code} · {i.quantity} · {orderStates[i.status]}
                            <ChevronRight />
                          </button>
                        ))}
                      </section>
                      <Numbers
                        o={{ ...o, status: "paid", numbers: consolidated }}
                      />
                    </>
                  ) : (
                    <>
                      {view === "result" && <ResultBox o={o} />}
                      {o.status === "paid" && (
                        <button
                          className="primary proofButton"
                          onClick={() => load("proof", o.code)}
                        >
                          <CheckCircle2 />
                          Visualizar comprovante
                        </button>
                      )}
                      {o.status === "pending" && (
                        <section className="box payment6">
                          <h2>
                            <Clock3 />
                            Tempo restante · {clock(ms)}
                          </h2>
                          <Pix
                            order={o}
                            left={ms}
                            check={async () => {
                              await api({ op: "verify", code: o.code });
                              await load(view, o.code, true);
                            }}
                          />
                          <button disabled={!ms} onClick={() => cancel(o)}>
                            Cancelar reserva
                          </button>
                        </section>
                      )}
                      <Numbers o={o} key={o.code} />
                      <section className="box">
                        <h2>Detalhes do pedido</h2>
                        <p>{notice[o.status]}</p>
                        <p>
                          {o.name} · {o.cpfMask} · {o.phoneMask} {o.email}
                        </p>
                        <p>
                          {o.quantity} × {money(o.unit)} · {money(o.amount)} ·
                          Pix
                        </p>
                        <ol className="timeline6">
                          <li>Pedido criado · {dateTime(o.created)}</li>
                          <li>Números reservados · {dateTime(o.created)}</li>
                          {o.paid && (
                            <li>Pagamento confirmado · {dateTime(o.paid)}</li>
                          )}
                          {o.status === "paid" && (
                            <li>Participação garantida</li>
                          )}
                          {o.cancelled && (
                            <li>Pedido cancelado · {dateTime(o.cancelled)}</li>
                          )}
                          {o.ends && (
                            <li>Sorteio realizado · {dateTime(o.ends)}</li>
                          )}
                        </ol>
                        <details>
                          <summary>Regulamento aceito</summary>
                          <p style={{ whiteSpace: "pre-wrap" }}>
                            {o.rules || "Versão indisponível."}
                          </p>
                        </details>
                        <div className="tools">
                          <button onClick={() => load("group", o.code)}>
                            Por sorteio
                          </button>
                          {o.state === "open" && (
                            <a href={"/sorteio/" + o.slug}>
                              Comprar mais números
                            </a>
                          )}
                        </div>
                      </section>
                      {view !== "result" && <ResultBox o={o} />}
                    </>
                  )}
                </>
              )}
            </>
          )
        )}
      </main>
    </div>
  );
}
