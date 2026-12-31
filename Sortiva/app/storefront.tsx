"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  Tickets,
  CalendarDays,
  Dices,
  Grid3X3,
  ChevronRight,
  ChevronLeft,
  Minus,
  Plus,
  Search,
  X,
  ChevronDown,
  ArrowUp,
  Check,
  ShieldCheck,
} from "lucide-react";
import { states, money, dateBR } from "./numbered";
import {
  display,
  notice,
  labels,
  capacity,
  type Answer,
  type Info,
  type Browse,
} from "./public-model";
import { Gallery, Share } from "./shop-gallery";
import "./storefront.css";
import Checkout from "./checkout";
const initialQuery: Browse = {
  manual: [],
  auto: 0,
  page: 0,
  size: 50,
  filter: "all",
  review: false,
};
const disclaimer =
  "A seleção não é uma reserva. A disponibilidade só será garantida após uma reserva válida.";
export default function Storefront({
  initial,
  slug,
  preview = false,
}: {
  initial: Info;
  slug: string;
  preview?: boolean;
}) {
  const [checkout, changeCheckout] = useState(false);
  const [info, setInfo] = useState(initial),
    [query, set] = useState(initialQuery),
    [cells, show] = useState<Answer["cells"]>([]),
    [mode, switchMode] = useState(
      initial.selection === "random" ? "random" : "manual",
    );
  const [message, say] = useState(""),
    [error, fail] = useState(""),
    [loading, load] = useState(true),
    [busy, wait] = useState(false),
    [search, find] = useState(""),
    [jump, to] = useState(""),
    [highlight, flash] = useState<number>(),
    [expanded, expand] = useState(false),
    [receipt, review] = useState<Answer>();
  const modal = useRef<HTMLDialogElement>(null),
    anchor = useRef<HTMLElement>(null),
    seq = useRef(0);
  const { manual, auto, page, size, filter } = query;
  const qty = manual.length + auto,
    limit = capacity(info),
    reason = notice(info),
    remaining = limit - qty;
  const pages = Math.max(
    1,
    Math.ceil((filter === "selected" ? manual.length : info.count) / size),
  );
  const start = info.first + page * size;
  const goBack = () =>
    anchor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  useEffect(() => {
    if (receipt) modal.current?.showModal();
  }, [receipt]);
  const refresh = useCallback(
    async (q: Browse, signal?: AbortSignal) => {
      if (preview) return;
      const id = ++seq.current;
      try {
        const res = await fetch("/api/publico/" + slug, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(q),
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(9000)])
            : AbortSignal.timeout(9000),
        });
        const data = (await res.json()) as Answer;
        if (id !== seq.current || signal?.aborted) return;
        if (!data.info) throw Error();
        const c = data.info;
        setInfo(c);
        fail("");
        show(data.cells);
        load(false);
        const lost = new Set(data.unavailable);
        const valid = q.manual.filter(
          (n) => !lost.has(n) && n >= c.first && n < c.first + c.count,
        );
        const nextAuto = Math.max(
          0,
          Math.min(q.auto, capacity(c) - valid.length),
        );
        if (
          c.first !== initial.first ||
          c.count !== initial.count ||
          c.selection !== initial.selection ||
          c.price !== initial.price ||
          q.manual.length + q.auto > Math.min(c.max, c.limit || c.max)
        ) {
          modal.current?.close();
          fail(
            "A configuração mudou. Recarregue a página para conferir as novas condições.",
          );
          return;
        }
        if (lost.size || nextAuto !== q.auto) {
          modal.current?.close();
          say(
            lost.size
              ? "Indisponíveis e removidos: " +
                  [...lost].map((n) => display(c, n)).join(", ") +
                  ". Confira os números restantes."
              : "Quantidade automática ajustada à disponibilidade.",
          );
          set((old) => ({
            ...old,
            page: old.filter === "selected" ? 0 : old.page,
            manual: old.manual.filter((n) => !lost.has(n)),
            auto: Math.min(old.auto, nextAuto),
          }));
          return;
        }
        if (q.search !== undefined && !q.review) {
          const cell = data.cells.find((t) => t.n === q.search);
          set((old) => ({ ...old, search: undefined }));
          if (cell) {
            flash(cell.n);
            say(display(c, cell.n) + " · " + labels[cell.state]);
            requestAnimationFrame(() =>
              document
                .getElementById("ticket-" + cell.n)
                ?.scrollIntoView({ block: "center", behavior: "smooth" }),
            );
          }
        }
        if (data.error) {
          say(data.error);
          modal.current?.close();
          return;
        }
        if (notice(c)) {
          modal.current?.close();
          return;
        }
        if (q.review && data.total !== undefined) {
          review(data);
        }
      } catch {
        if (!signal?.aborted && seq.current === id) {
          fail(
            "Não foi possível atualizar a disponibilidade. Tentando novamente…",
          );
          modal.current?.close();
        }
      } finally {
        if (q.review) wait(false);
      }
    },
    [slug, preview, initial],
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 600px)");
    function resize() {
      set((old) => {
        const size = media.matches ? 30 : 50;
        return old.size === size
          ? old
          : { ...old, page: Math.floor((old.page * old.size) / size), size };
      });
    }
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    if (preview || busy || checkout) return;
    const controller = new AbortController();
    const update = () => {
      if (!document.hidden) void refresh(query, controller.signal);
    };
    const timer = setTimeout(update, 90);
    const poll = setInterval(update, 6000);
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [query, refresh, busy, preview, checkout]);
  useEffect(() => {
    if (highlight === undefined) return;
    const timer = setTimeout(() => flash(undefined), 2500);
    return () => clearTimeout(timer);
  }, [highlight]);
  function modify(change: Partial<Browse>) {
    say("");
    set((old) => {
      const next = { ...old, search: undefined, ...change };
      if (next.filter === "selected")
        next.page = Math.min(
          next.page,
          Math.max(0, Math.ceil(next.manual.length / next.size) - 1),
        );
      return next;
    });
  }
  function navigate(n: number, f = filter, lookup?: number) {
    if (
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n >= Math.ceil(info.count / size) ||
      (f === "selected" && n >= pages && f === filter)
    ) {
      say("Informe uma página válida.");
      return;
    }
    load(true);
    show([]);
    to("");
    modify({ page: n, filter: f, search: lookup });
  }
  function toggle(n: number) {
    if (manual.includes(n)) modify({ manual: manual.filter((v) => v !== n) });
    else if (remaining > 0) modify({ manual: [...manual, n] });
    else say("Você atingiu o limite disponível para este pedido.");
  }
  function amount(n: number) {
    if (!Number.isInteger(n) || n < 0) return;
    modify({ auto: Math.min(n, Math.max(0, limit - manual.length)) });
    if (n > limit - manual.length)
      say("Quantidade ajustada ao limite disponível.");
  }
  const clear = () => {
    find("");
    modify({ auto: 0, manual: [], page: 0, filter: "all" });
    expand(false);
  };
  const pct = (100 * info.sold) / info.count;
  const chips = (editable: boolean) => (
    <div className="picks">
      {manual.map((n) =>
        editable ? (
          <button
            key={n}
            aria-label={"Remover " + display(info, n)}
            onClick={() => toggle(n)}
          >
            {display(info, n)}
            <X />
          </button>
        ) : (
          <span key={n}>{display(info, n)}</span>
        ),
      )}
    </div>
  );
  const totalText =
    qty === 1
      ? "1 número selecionado"
      : qty.toLocaleString("pt-BR") + " números selecionados";
  return (
    <div className="shop">
      {!preview && (
        <header>
          <div className="shopWrap">
            <b>
              <Tickets />
              Sortiva
            </b>
            <a className="buyerLink" href="/meus-numeros">
              Meus números
            </a>
            {!checkout && <Share title={info.title} />}
          </div>
        </header>
      )}
      <main className="shopWrap">
        {!preview && (
          <Checkout
            slug={slug}
            info={info}
            q={query}
            active={checkout}
            change={changeCheckout}
            conflict={(numbers, message) => {
              const lost = new Set(numbers);
              set((old) => ({
                ...old,
                page: 0,
                manual: old.manual.filter((n) => !lost.has(n)),
              }));
              say(
                message +
                  (numbers.length
                    ? " Indisponíveis: " +
                      numbers.map((n) => display(info, n)).join(", ")
                    : ""),
              );
              requestAnimationFrame(goBack);
            }}
          />
        )}
        {!checkout && (
          <>
            <div className="prize">
              <Gallery images={info.images} title={info.prize} />
              <section className="prizeText">
                <span className="phase" data-state={info.state}>
                  {info.state === "open" && info.sold === info.count
                    ? "Esgotado"
                    : states[info.state]}
                </span>
                <h1>{info.title}</h1>
                <p>{info.description}</p>
                <div className="unit">
                  <strong>{money(info.price)}</strong>por número
                </div>
                <div className="when">
                  <CalendarDays size={19} />
                  <span>
                    Sorteio previsto <time>{dateBR(info.scheduled)}</time>
                  </span>
                </div>
                <div className="soldText">
                  <span>
                    {info.sold.toLocaleString("pt-BR")} de{" "}
                    {info.count.toLocaleString("pt-BR")} números vendidos
                  </span>
                  <strong>
                    {pct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
                  </strong>
                </div>
                <progress
                  max={info.count}
                  value={info.sold}
                  aria-label="Progresso das vendas"
                />
              </section>
            </div>
            {error && <p role="alert">{error}</p>}
            {reason || preview ? (
              <div className="closed" role="status">
                {info.winner != null ? (
                  <div>
                    <h2>SORTEIO FINALIZADO</h2>
                    <p>{reason}</p>
                    <p>Ganhador · {info.winnerName}</p>
                    <a
                      style={{ color: "#cdb1ff" }}
                      href={"/sorteio/" + slug + "/resultado"}
                    >
                      Ver resultado completo
                    </a>
                  </div>
                ) : (
                  reason || "Pré-visualização administrativa"
                )}
              </div>
            ) : (
              <div className="shopBody">
                <section className="picker" ref={anchor}>
                  <div className="pickerTitle">
                    <h2>Selecione seus números</h2>
                    <small>
                      De {info.min} a {info.max} por pedido
                    </small>
                  </div>
                  {info.selection === "both" && (
                    <div className="switch">
                      <button
                        aria-pressed={mode === "manual"}
                        onClick={() => switchMode("manual")}
                      >
                        <Grid3X3 />
                        Escolher meus números
                      </button>
                      <button
                        aria-pressed={mode === "random"}
                        onClick={() => switchMode("random")}
                      >
                        <Dices />
                        Seleção automática
                      </button>
                    </div>
                  )}
                  {mode === "manual" ? (
                    <>
                      <div className="findRow">
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const n = Number(search);
                            if (
                              !/^\d{1,10}$/.test(search) ||
                              n < info.first ||
                              n >= info.first + info.count
                            )
                              return say("Número fora da faixa deste sorteio.");
                            navigate(
                              Math.floor((n - info.first) / size),
                              "all",
                              n,
                            );
                          }}
                        >
                          <input
                            type="search"
                            inputMode="numeric"
                            placeholder="Buscar número"
                            aria-label="Buscar número"
                            value={search}
                            onChange={(e) => find(e.target.value)}
                          />
                          <button aria-label="Pesquisar">
                            <Search />
                          </button>
                        </form>
                        <select
                          aria-label="Filtrar números"
                          value={filter}
                          onChange={(e) =>
                            navigate(0, e.target.value as Browse["filter"])
                          }
                        >
                          <option value="all">Todos</option>
                          <option value="free">Só disponíveis</option>
                          <option value="selected">
                            Selecionados ({manual.length})
                          </option>
                        </select>
                      </div>
                      <div className="key">
                        {Object.entries(labels).map(([k, v]) => (
                          <span key={k} data-kind={k}>
                            {v}
                          </span>
                        ))}
                      </div>
                      <div
                        className="slots"
                        style={
                          {
                            "--slot":
                              Math.max(
                                size === 30 ? 48 : 60,
                                display(info, info.first).length * 9 + 12,
                              ) + "px",
                          } as React.CSSProperties
                        }
                        aria-busy={loading}
                      >
                        {cells.map(({ n, state }) => {
                          const chosen = manual.includes(n);
                          return (
                            <button
                              key={n}
                              id={"ticket-" + n}
                              data-kind={chosen ? "chosen" : state}
                              className={highlight === n ? "flash" : ""}
                              aria-pressed={chosen}
                              title={labels[state]}
                              disabled={state !== "available" || busy}
                              onClick={() => toggle(n)}
                            >
                              {display(info, n)}
                            </button>
                          );
                        })}
                      </div>
                      {!cells.length && (
                        <p>
                          {loading
                            ? "Consultando números…"
                            : filter === "selected"
                              ? "Nenhum número escolhido manualmente."
                              : "Não há números disponíveis nesta página."}
                        </p>
                      )}
                      <div className="pages">
                        <span>
                          {filter === "selected"
                            ? manual.length + " selecionados"
                            : "Exibindo " +
                              display(info, start) +
                              " a " +
                              display(
                                info,
                                Math.min(
                                  start + size,
                                  info.first + info.count,
                                ) - 1,
                              ) +
                              " de " +
                              info.count.toLocaleString("pt-BR")}
                        </span>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!/^\d+$/.test(jump) || Number(jump) > pages)
                              return say("Informe uma página válida.");
                            navigate(Number(jump) - 1);
                          }}
                        >
                          <button
                            type="button"
                            aria-label="Página anterior"
                            disabled={page === 0}
                            onClick={() => navigate(page - 1)}
                          >
                            <ChevronLeft />
                          </button>
                          <input
                            inputMode="numeric"
                            aria-label="Ir para página"
                            placeholder={String(page + 1)}
                            value={jump}
                            onChange={(e) => to(e.target.value)}
                          />{" "}
                          de {pages}
                          {jump ? (
                            <button aria-label="Ir">Ir</button>
                          ) : (
                            <button
                              type="button"
                              aria-label="Próxima página"
                              disabled={page >= pages - 1}
                              onClick={() => navigate(page + 1)}
                            >
                              <ChevronRight />
                            </button>
                          )}
                        </form>
                      </div>
                    </>
                  ) : (
                    <div className="automatic">
                      <h3>Quantos números você quer?</h3>
                      <p>
                        A escolha aleatória será feita na reserva, entre os
                        números disponíveis.
                      </p>
                      <div className="counter">
                        <button
                          aria-label="Diminuir"
                          disabled={!auto}
                          onClick={() => amount(auto - 1)}
                        >
                          <Minus />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={limit - manual.length}
                          aria-label="Quantidade automática"
                          value={auto || ""}
                          placeholder="0"
                          onChange={(e) => amount(Number(e.target.value))}
                        />
                        <button
                          disabled={remaining <= 0}
                          aria-label="Aumentar"
                          onClick={() => amount(auto + 1)}
                        >
                          <Plus />
                        </button>
                      </div>
                      <div className="increments">
                        {[1, 5, 10, 20, 50, 100]
                          .filter((n) => n <= limit)
                          .map((n) => (
                            <button
                              key={n}
                              disabled={n > remaining}
                              onClick={() => amount(auto + n)}
                            >
                              +{n}
                            </button>
                          ))}
                      </div>
                      <p>
                        {auto} automáticos · {money(info.price * auto)}
                      </p>
                    </div>
                  )}
                  <p className="fine selectionHint">{disclaimer}</p>
                  <div role="status" className="feedback">
                    {message ||
                      (qty && qty < info.min
                        ? "Selecione pelo menos " + info.min + " números."
                        : "")}
                  </div>
                </section>
                <section className={"basket" + (expanded ? " expanded" : "")}>
                  <div className="basketInfo">
                    <h3>Resumo da seleção</h3>
                    {chips(true)}
                    {auto > 0 && <p>Automáticos: {auto}</p>}
                    <p>
                      {qty} × {money(info.price)}
                    </p>
                    {qty > 0 && <button onClick={clear}>Limpar seleção</button>}
                    <p className="fine">{disclaimer}</p>
                  </div>
                  <div className="payRow">
                    <button
                      className="expand"
                      aria-description="Resumo da seleção"
                      aria-expanded={expanded}
                      onClick={() => (qty ? expand(!expanded) : goBack())}
                    >
                      <span>
                        {qty ? totalText : "Selecionar números"}
                        <ChevronDown />
                      </span>
                      <strong>{money(qty * info.price)}</strong>
                    </button>
                    <button
                      className="purple"
                      disabled={
                        !!error || busy || qty < info.min || qty > limit
                      }
                      onClick={() => {
                        wait(true);
                        void refresh({
                          ...query,
                          review: true,
                          search: undefined,
                        });
                      }}
                    >
                      {busy ? "Conferindo…" : "Continuar"}
                      <ChevronRight />
                    </button>
                  </div>
                </section>
              </div>
            )}
            <details className="rules">
              <summary>
                Regulamento e informações <ChevronDown />
              </summary>
              <h3>{info.prize}</h3>
              <p>{info.prizeDescription}</p>
              <h3>Regras de participação</h3>
              <p>{info.rules}</p>
              <p>
                De {info.min} a {info.max} números por pedido.{" "}
                {info.limit
                  ? "Limite de " + info.limit + " por participante."
                  : ""}{" "}
                Prazo de reserva de {info.minutes} minutos.
              </p>
              <p>
                Sorteio previsto para {dateBR(info.scheduled)} (Brasília). O
                sistema sorteia um número entre os vendidos, com chances iguais
                para cada número.
              </p>
              {info.instructions && <p>{info.instructions}</p>}
            </details>
            {!preview && !reason && (
              <button className="backPick" onClick={goBack}>
                <ArrowUp />
                Voltar à seleção
              </button>
            )}
            <dialog
              className="shopDialog"
              onClose={() => review(undefined)}
              ref={modal}
              aria-label="Revisão da seleção"
            >
              <button
                className="x"
                aria-label="Fechar revisão"
                onClick={() => modal.current?.close()}
              >
                <X />
              </button>
              <h3>Revisão da seleção</h3>
              <p>{info.title}</p>
              {chips(false)}
              {auto > 0 && (
                <>
                  <p>Quantidade automática: {auto}</p>
                  <p>
                    Amostra aleatória, sem reserva:{" "}
                    {receipt?.sample?.map((n) => display(info, n)).join(", ")}
                  </p>
                </>
              )}
              <p>
                {totalText} × {money(info.price)}
              </p>
              <strong>Total {money(receipt?.total ?? 0)}</strong>
              <p>
                <ShieldCheck size={18} /> {disclaimer}
              </p>
              <button
                className="purple"
                onClick={() => {
                  modal.current?.close();
                  review(undefined);
                  changeCheckout(true);
                }}
              >
                Identificar comprador <ChevronRight />
              </button>
              <button onClick={() => modal.current?.close()}>
                <Check />
                Voltar à seleção
              </button>
            </dialog>
          </>
        )}
      </main>
    </div>
  );
}
