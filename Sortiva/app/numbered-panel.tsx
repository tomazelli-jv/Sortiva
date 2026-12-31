import { useRouter } from "next/navigation";
import Orders from "./order-panel";
import Storefront from "./storefront";
import Image from "next/image";
import { useState, useEffect, useCallback } from "react";
import {
  Plus,
  Ticket,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import {
  actions,
  allowed,
  states,
  dateBR,
  money,
  type RecordView,
  type Action,
} from "./numbered";
import Wizard, { Summary } from "./numbered-wizard";
import "./numbered.css";

const labels = {
  available: "Disponível",
  reserved: "Reservado",
  sold: "Vendido",
  blocked: "Bloqueado",
};
type PageNumber = { label: string; state: keyof typeof labels };
type Payload = {
  items: RecordView[];
  count: number;
  item: RecordView;
  numbers: PageNumber[];
  error: string;
};
function Pager({
  page,
  total,
  change,
}: {
  page: number;
  total: number;
  change: (i: number) => void;
}) {
  if (total <= 1) return null;
  return (
    <div className="pager">
      <button
        disabled={!page}
        aria-label="Página anterior"
        onClick={() => change(page - 1)}
      >
        <ChevronLeft />
      </button>
      <span>
        {page + 1} de {total}
      </span>
      <button
        disabled={page + 1 >= total}
        aria-label="Próxima página"
        onClick={() => change(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
export default function Numbered({
  secret,
  initial,
  exit,
}: {
  secret: string;
  initial: string;
  exit: () => void;
}) {
  const router = useRouter();
  const [orders, openOrders] = useState<RecordView>();
  const [copied, copy] = useState("");
  const [screen, show] = useState(
      initial.startsWith("view:") ? "view" : initial,
    ),
    [items, setItems] = useState<RecordView[]>([]),
    [count, setCount] = useState(0),
    [page, setPage] = useState(0),
    [selected, pick] = useState<RecordView>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [revision, reload] = useState(0),
    [numbers, setNumbers] = useState<PageNumber[]>([]),
    [part, move] = useState(0),
    [loaded, ready] = useState(false);
  const api = useCallback(
    async (op: string, fields: object = {}, signal?: AbortSignal) => {
      const res = await fetch("/api", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Key": "Bearer " + secret,
        },
        body: JSON.stringify({ action: "numbered", op, ...fields }),
        signal: signal ?? AbortSignal.timeout(15000),
      });
      const data = (await res.json()) as Payload;
      if (!res.ok) throw Error(data.error || "Operação indisponível.");
      return data;
    },
    [secret],
  );
  function back() {
    warn("");
    show("list");
    pick(undefined);
    move(0);
    setNumbers([]);
    ready(false);
    reload((n) => n + 1);
  }
  useEffect(() => {
    if (screen === "new" || screen === "edit" || screen === "preview") return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        if (screen === "view") {
          const [a, b] = await Promise.all([
            api(
              "view",
              { id: selected?.id ?? initial.slice(5) },
              controller.signal,
            ),
            api(
              "numbers",
              { id: selected?.id ?? initial.slice(5), page: part },
              controller.signal,
            ),
          ]);
          if (controller.signal.aborted) return;
          pick(a.item);
          setNumbers(b.numbers);
        } else {
          const data = await api("list", { page }, controller.signal);
          if (controller.signal.aborted) return;
          setItems(data.items);
          setCount(data.count);
          if (!data.items.length && page) setPage(page - 1);
        }
        ready(true);
      } catch (e) {
        if (!controller.signal.aborted)
          warn(e instanceof Error ? e.message : "Falha de conexão.");
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [screen, selected?.id, page, part, revision, api, initial]);
  async function run(op: string, item?: RecordView, config?: object) {
    if (busy) return;
    if (
      [
        "cancel",
        "close",
        "delete",
        "start",
        "pause",
        "resume",
        "publish",
      ].includes(op) &&
      !confirm(
        (op === "publish" ? "Confirmar configuração" : actions[op as Action]) +
          " — " +
          (item?.config.title || "novo sorteio") +
          "?",
      )
    )
      return;
    wait(true);
    warn("");
    try {
      const data = await api(op === "edit" || op === "preview" ? "view" : op, {
        id: item?.id,
        version: item?.version,
        config,
      });
      if (op === "view" || op === "edit" || op === "preview") {
        pick(data.item);
        show(op);
        move(0);
        return;
      }
      setPage(0);
      back();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      wait(false);
    }
  }
  if (screen === "preview" && selected)
    return (
      <div>
        <button onClick={back}>
          <ArrowLeft />
          Voltar à lista
        </button>
        <Storefront
          preview
          slug={selected.slug}
          initial={{
            ...selected.config,
            state: selected.state,
            sold: selected.sold,
            available: selected.available,
            reserved: selected.reserved,
            images: [selected.config.cover, ...selected.config.images].filter(
              Boolean,
            ),
          }}
        />
      </div>
    );
  if (orders)
    return (
      <Orders
        item={orders}
        secret={secret}
        exit={() => {
          openOrders(undefined);
          back();
        }}
      />
    );
  function controls(item: RecordView) {
    const path = "/sorteio/" + item.slug;
    return (
      <div className="controls">
        <button onClick={() => run("view", item)}>Visualizar</button>
        {item.state !== "draft" && (
          <button onClick={() => openOrders(item)}>Pedidos</button>
        )}
        {item.state === "draft" ? (
          <button onClick={() => run("preview", item)}>Pré-visualizar</button>
        ) : (
          <>
            <button
              onClick={() => window.open(path, "_blank", "noopener,noreferrer")}
            >
              Pré-visualizar
            </button>
            <button
              onClick={async () => {
                const url = location.origin + path;
                try {
                  await navigator.clipboard.writeText(url);
                  copy(item.id);
                  setTimeout(() => copy(""), 2200);
                } catch {
                  window.prompt("Copie o link", url);
                }
              }}
            >
              {copied === item.id ? "Link copiado" : "Copiar link"}
            </button>
          </>
        )}
        {["closed", "drawing", "finished"].includes(item.state) && (
          <button
            className="purple"
            onClick={() =>
              router.push("/apuracao?id=" + encodeURIComponent(item.id))
            }
          >
            {item.state === "closed"
              ? item.sold && !item.reserved && !item.impediment
                ? "Realizar sorteio"
                : "Conferir pendências"
              : "Ver apuração"}
          </button>
        )}
        <select
          disabled={busy}
          aria-label={"Ações de " + item.config.title}
          value=""
          onChange={(e) => void run(e.target.value, item)}
        >
          <option value="" disabled>
            Ações
          </option>
          {allowed[item.state]
            .filter((op) => op !== "start" && !(op === "edit" && item.locked))
            .map((op) => (
              <option
                key={op}
                value={op}
                disabled={op === "start" && (!item.sold || !!item.reserved)}
              >
                {actions[op]}
              </option>
            ))}
        </select>
      </div>
    );
  }
  return (
    <section className="numbered">
      <div className="nbar">
        <div>
          <small>ADMINISTRAÇÃO · SEM COBRANÇAS</small>
          <h1>
            {screen === "edit"
              ? "Editar sorteio"
              : screen === "new"
                ? "Novo sorteio numerado"
                : screen === "view"
                  ? selected?.config.title
                  : "Sorteios numerados"}
          </h1>
        </div>
        {screen === "list" && (
          <button
            className="purple"
            onClick={() => {
              warn("");
              show("new");
            }}
          >
            <Plus />
            Novo numerado
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {busy && <small role="status">Processando…</small>}
      {screen === "new" || screen === "edit" ? (
        <Wizard
          item={selected}
          busy={busy}
          back={back}
          save={(c, draft) => run(draft ? "save" : "publish", selected, c)}
        />
      ) : screen === "view" && selected ? (
        <>
          <div className="nbar">
            <button onClick={back}>
              <ArrowLeft />
              Voltar à lista
            </button>
            <span className="badge">{states[selected.state]}</span>
          </div>
          <div className="nbox">
            {selected.result && <h2>Número vencedor · {selected.result}</h2>}
            <Summary c={selected.config} />
            <h2>Números</h2>
            <div className="legend">
              {Object.entries(labels).map(([k, v]) => (
                <span key={k} className={k}>
                  {v} · {selected[k as keyof typeof labels]}
                </span>
              ))}
            </div>
            <div className="numberGrid">
              {numbers.map((n) => (
                <span key={n.label} title={labels[n.state]} className={n.state}>
                  {n.label}
                </span>
              ))}
            </div>
            <Pager
              page={part}
              total={Math.ceil(selected.config.count / 50)}
              change={(i) => {
                setNumbers([]);
                move(i);
              }}
            />
          </div>
        </>
      ) : (
        <>
          <div className="nbar">
            <button onClick={exit}>
              <ArrowLeft />
              Sorteios por participantes
            </button>
            <button
              onClick={() => {
                warn("");
                reload((n) => n + 1);
              }}
            >
              <RefreshCw />
              Atualizar
            </button>
          </div>
          {!loaded ? (
            <p role="status">Carregando sorteios…</p>
          ) : !items.length ? (
            <div className="empty">
              <Ticket />
              <h3>Nenhum sorteio numerado</h3>
              <p>Crie um sorteio ou salve um rascunho para continuar depois.</p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Sorteio</th>
                  <th>Números</th>
                  <th>Arrecadação</th>
                  <th>Gerenciar</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const c = item.config,
                    pct = (100 * item.sold) / c.count;
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="overview">
                          {c.cover ? (
                            <Image
                              unoptimized
                              width={122}
                              height={88}
                              src={c.cover}
                              alt="Capa"
                            />
                          ) : (
                            <Ticket />
                          )}
                          <div>
                            <span className="badge" data-state={item.state}>
                              {states[item.state]}
                            </span>
                            <h3>{c.title}</h3>
                            <small>{dateBR(c.scheduled)}</small>
                          </div>
                        </div>
                        {item.result && <p>Vencedor · {item.result}</p>}
                      </td>
                      <td>
                        <strong>
                          {c.count.toLocaleString("pt-BR")} × {money(c.price)}
                        </strong>
                        <progress max={c.count} value={item.sold} />
                        <small>
                          {item.sold} vendidos (
                          {pct.toLocaleString("pt-BR", {
                            maximumFractionDigits: 2,
                          })}
                          %) · {item.available} disponíveis
                        </small>
                        <small>
                          {item.reserved} reservados · {item.blocked} bloqueados
                        </small>
                      </td>
                      <td>
                        <small>Confirmada</small>
                        <strong>{money(item.confirmed)}</strong>
                        <small>Potencial · {money(item.potential)}</small>
                      </td>
                      <td>{controls(item)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <Pager page={page} total={Math.ceil(count / 6)} change={setPage} />
        </>
      )}
    </section>
  );
}
