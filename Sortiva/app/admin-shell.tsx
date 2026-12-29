import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Tickets,
  ShoppingBag,
  Users,
  Wallet,
  FileChartColumn,
  History,
  Settings,
  LogOut,
  Menu,
  X,
  Gift,
  RefreshCw,
} from "lucide-react";
import { dateTime, orderStates, type Order } from "./identity";
import { display, periods, tabs, reports, settingLabels } from "./admin-model";
import { Charts, Metrics, brl, type Data7 } from "./admin-charts";
import "./admin.css";
const menu = [
  "Dashboard",
  "Sorteios",
  "Pedidos",
  "Participantes",
  "Financeiro",
  "Relatórios",
  "Histórico",
  "Configurações",
];
const initial = {
  period: 3,
  from: "",
  to: "",
  draw: "",
  state: "",
  source: "",
  person: "",
  q: "",
  cpf: "",
  page: 0,
  size: 10,
  sort: "",
  asc: false,
  group: 1,
};
async function request(body: object, signal?: AbortSignal) {
  const r = await fetch("/api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Key": "Bearer session",
    },
    body: JSON.stringify({ action: "admin", ...body }),
    signal,
  });
  if (!r.ok)
    throw Error(
      ((await r.json()) as { error: string }).error || "Consulta indisponível",
    );
  return r;
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Sem conexão";
export default function AdminShell({
  signed,
  manage,
  exit,
  children,
}: {
  signed: boolean;
  manage: (s: string) => void;
  exit: () => void;
  children: ReactNode;
}) {
  return signed ? (
    <Shell manage={manage} exit={exit}>
      {children}
    </Shell>
  ) : (
    children
  );
}
function Shell({
  manage,
  exit,
  children,
}: {
  manage: (s: string) => void;
  exit: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const [groups, groupByDraw] = useState<import("./admin-model").Row[]>([]);
  const [historic, readHistory] = useState<import("./admin-model").Row>();
  const [direct] = useState(
    () => new URLSearchParams(window.location.search).get("pedidos") || "",
  );
  const [screen, go] = useState(direct ? 2 : 0),
    [drawer, toggle] = useState(false),
    [small, collapse] = useState(false),
    [filters, set] = useState({ ...initial, draw: direct }),
    [tab, choose] = useState(0),
    [report, select] = useState(0),
    [data, show] = useState<Data7>(),
    [loading, wait] = useState(true),
    [error, warn] = useState(""),
    [revision, refresh] = useState(0),
    [detail, inspect] = useState<Order>(),
    [notice, tell] = useState("");
  const type = [0, 0, 1, 2, 4, report, 6, 0][screen],
    overview = screen === 0 || (screen === 4 && !tab),
    op = screen === 7 ? "settings" : overview ? "dashboard" : "table";
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        toggle(false);
        inspect(undefined);
        readHistory(undefined);
      }
    };
    const update = () => {
      if (!document.hidden && screen !== 1 && screen !== 7)
        refresh((n) => n + 1);
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("visibilitychange", update);
    const timer = setInterval(update, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", update);
    };
  }, [screen]);
  const payload = { ...filters, tab: screen === 4 ? tab : 0, report: type, op };
  function change(values: Partial<typeof initial>) {
    set((f) => ({ ...f, page: 0, ...values }));
    wait(true);
    refresh((n) => n + 1);
  }
  function navigate(i: number, draw?: string, person = "", panel = "") {
    if (i === 1) manage(panel);
    change({
      sort: "",
      person,
      ...(i !== 3 ? { cpf: "" } : {}),
      ...([0, 4].includes(i) ? { q: "" } : {}),
      ...(draw === undefined ? {} : { draw, q: "", state: "", cpf: "" }),
      ...(i === 6 ? { period: 6 } : {}),
    });
    choose(0);
    go(i);
    toggle(false);
    inspect(undefined);
    readHistory(undefined);
    tell("");
    warn("");
    window.scrollTo(0, 0);
  }
  const body = JSON.stringify(payload);
  useEffect(() => {
    if (!filters.person) return;
    const c = new AbortController();
    request({ ...JSON.parse(body), op: "profile" }, c.signal)
      .then(
        (r) => r.json() as Promise<{ groups: import("./admin-model").Row[] }>,
      )
      .then((d) => {
        if (!c.signal.aborted) groupByDraw(d.groups);
      })
      .catch((e) => {
        if (!c.signal.aborted) warn(message(e));
      });
    return () => c.abort();
  }, [body, filters.person]);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(async () => {
      try {
        warn("");
        const d = (await (
          await request(JSON.parse(body), c.signal)
        ).json()) as Data7;
        if (!c.signal.aborted) {
          show(d);
          sessionStorage.setItem(
            "sortivaDefaults",
            JSON.stringify({
              minutes: +d.settings.minutes,
              rules: d.settings.rules,
            }),
          );
        }
      } catch (e) {
        if (!c.signal.aborted) {
          warn(message(e));
          show(undefined);
        }
      } finally {
        if (!c.signal.aborted) wait(false);
      }
    }, 180);
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [body, revision]);
  async function run(fn: () => Promise<void>) {
    try {
      warn("");
      tell("");
      await fn();
    } catch (e) {
      warn(message(e));
    }
  }
  function exportFile(format: string) {
    void run(async () => {
      const res = await request({ ...payload, format }),
        url = URL.createObjectURL(await res.blob()),
        link = document.createElement("a");
      link.href = url;
      link.download = "Sortiva-" + reports[type] + "." + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }
  function openOrder(id: string, code: string) {
    void run(async () => {
      const r = await request({ action: "numbered", op: "detail", id, code });
      inspect(((await r.json()) as { order: Order }).order);
    });
  }
  const draws =
      data?.draws?.filter((d) => !filters.draw || d.id === filters.draw) || [],
    active = draws.filter((d) =>
      ["open", "scheduled", "paused"].includes(d.state),
    );
  const columns = Object.keys(data?.rows?.[0] || {}).filter(
    (k) => !k.startsWith("_"),
  );
  const stateName = (k: string) =>
    orderStates[k as keyof typeof orderStates] ||
    (
      {
        received: "Confirmado",
        review: "Em análise",
        creating: "Criando",
        reserved: "Reservado",
        sold: "Vendido",
        published: "Publicado",
        create: "Criação",
        publish: "Publicação",
        reserve: "Reserva",
        close: "Encerramento",
        pause: "Pausa",
        resume: "Retomada",
        start: "Início",
        cancel: "Cancelamento",
        save: "Cadastro",
        order_create: "Novo pedido",
        order_expired: "Reserva expirada",
        order_cancelled: "Cancelamento",
        closed: "Encerrado",
        paused: "Pausado",
        finished: "Finalizado",
        draft: "Rascunho",
      } as Record<string, string>
    )[k] ||
    k;
  const options = (options: string[]) =>
    options.map((s, i) => (
      <option key={s} value={i}>
        {s}
      </option>
    ));
  const detailId =
    data?.rows?.find((r) => r.Código === detail?.code)?._draw ||
    data?.alerts?.find((r) => r.code === detail?.code)?.drawId;
  return (
    <div
      className={"admin7 " + (small ? "small7 " : "") + (drawer ? "open7" : "")}
    >
      {drawer && (
        <button
          className="shade7"
          aria-label="Fechar menu"
          onClick={() => toggle(false)}
        />
      )}
      <div className="sidebar7">
        <div className="brand7">
          <Tickets /> <span>{data?.settings.organizer || "Sortiva"}</span>
        </div>
        {menu.map((k, i) => {
          const Icon = [
            LayoutDashboard,
            Tickets,
            ShoppingBag,
            Users,
            Wallet,
            FileChartColumn,
            History,
            Settings,
          ][i];
          return (
            <button
              key={k}
              title={k}
              aria-label={k}
              aria-current={i === screen ? "page" : undefined}
              onClick={() => navigate(i)}
            >
              <Icon />
              <span>{k}</span>
            </button>
          );
        })}
      </div>
      <div className="area7">
        <div className="top7">
          <button
            aria-label="Menu"
            onClick={() =>
              matchMedia("(max-width:850px)").matches
                ? toggle(!drawer)
                : collapse(!small)
            }
          >
            <Menu />
          </button>
          <div className="env7">Homologação</div>
          <button id="drawMenu" onClick={() => navigate(1)}>
            <Tickets />
            Sorteios
          </button>
          <button
            onClick={() =>
              run(async () => {
                await request({ action: "logout" });
                sessionStorage.removeItem("sortivaDefaults");
                exit();
              })
            }
          >
            <LogOut />
            Sair
          </button>
        </div>
        {screen === 1 ? (
          children
        ) : (
          <div className="ops7">
            <div className="line7">
              <h1>{menu[screen]}</h1>
              <button
                aria-label="Atualizar"
                onClick={() => {
                  wait(true);
                  refresh((n) => n + 1);
                }}
              >
                <RefreshCw />
              </button>
            </div>
            {screen === 4 && (
              <div className="line7">
                {tabs.map((t, i) => (
                  <button
                    key={t}
                    aria-pressed={tab === i}
                    onClick={() => {
                      choose(i);
                      change({ sort: "" });
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            {screen === 5 && (
              <select
                aria-label="Relatório"
                value={report}
                onChange={(e) => {
                  select(+e.target.value);
                  change({ sort: "" });
                }}
              >
                {options(reports.slice(0, 6))}
              </select>
            )}
            {screen !== 7 && (
              <div className="filters7">
                <select
                  aria-label="Período"
                  value={filters.period}
                  onChange={(e) => change({ period: +e.target.value })}
                >
                  {options(periods)}
                </select>
                {filters.period === 7 && (
                  <>
                    <input
                      aria-label="De"
                      type="date"
                      value={filters.from}
                      onChange={(e) => change({ from: e.target.value })}
                    />
                    <input
                      aria-label="Até"
                      type="date"
                      value={filters.to}
                      onChange={(e) => change({ to: e.target.value })}
                    />
                  </>
                )}
                <select
                  aria-label="Sorteio"
                  value={filters.draw}
                  onChange={(e) => change({ draw: e.target.value })}
                >
                  <option value="">Todos os sorteios</option>
                  {data?.draws?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
                {!overview && (
                  <input
                    placeholder="Buscar nome ou código"
                    aria-label="Pesquisa"
                    value={filters.q}
                    onChange={(e) => change({ q: e.target.value })}
                  />
                )}
                <button onClick={() => change(initial)}>Limpar filtros</button>
                {screen !== 6 && (
                  <details>
                    <summary>
                      Mais filtros{" "}
                      {filters.person ||
                      filters.cpf ||
                      filters.state ||
                      filters.source
                        ? "• ativos"
                        : ""}
                    </summary>
                    <div className="line7">
                      <select
                        aria-label="Origem"
                        value={filters.source}
                        onChange={(e) => change({ source: e.target.value })}
                      >
                        <option value="">Sem legados</option>
                        <option value="mock">Simulador Pix</option>
                        <option value="asaas">Asaas</option>
                        <option value="local">Sem provedor</option>
                        <option value="legacy">Demonstração antiga</option>
                      </select>
                      <select
                        aria-label="Situação"
                        value={filters.state}
                        onChange={(e) => change({ state: e.target.value })}
                      >
                        <option value="">Todas as situações</option>
                        {Object.entries(orderStates).map(([k, v]) => (
                          <option value={k} key={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      {screen === 3 && (
                        <input
                          type="password"
                          autoComplete="off"
                          placeholder="CPF completo"
                          maxLength={11}
                          value={filters.cpf}
                          onChange={(e) =>
                            change({ cpf: e.target.value.replace(/\D/g, "") })
                          }
                        />
                      )}
                    </div>
                  </details>
                )}
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            {loading ? (
              <div className="skeleton7">Atualizando dados…</div>
            ) : (
              data && (
                <>
                  {screen === 7 ? (
                    <div className="grid7">
                      <form
                        className="box7"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const fields = Object.fromEntries(
                            new FormData(e.currentTarget),
                          );
                          void run(async () => {
                            await request({ ...fields, op: "save" });
                            tell("Configurações salvas para novos sorteios.");
                            refresh((n) => n + 1);
                          });
                        }}
                      >
                        {Object.entries(data.settings).map(([k, v], i) => (
                          <label key={k}>
                            {settingLabels[i]}
                            {k === "rules" ? (
                              <textarea name={k} defaultValue={v} />
                            ) : (
                              <input
                                name={k}
                                defaultValue={v}
                                readOnly={k === "timezone"}
                              />
                            )}
                          </label>
                        ))}
                        <button className="primary">
                          Salvar configurações
                        </button>
                      </form>
                      <div className="box7">
                        <h3>Integrações</h3>
                        {Object.entries(data.info).map(([k, v]) => (
                          <p key={k}>
                            {k} ·{" "}
                            {typeof v === "number"
                              ? dateTime(v)
                              : v || "Sem registro"}
                          </p>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {(overview || screen === 4 || screen === 5) && (
                        <Metrics data={data} />
                      )}
                      {overview ? (
                        <>
                          <div className="line7 summary7">
                            {Object.entries({
                              Realizados: draws.filter(
                                (d) => d.state === "finished",
                              ).length,
                              "Aguardando apuração": draws.filter(
                                (d) => d.state === "closed",
                              ).length,
                              "Aguardando publicação": draws.filter(
                                (d) => d.victor && !d.published,
                              ).length,
                              Ativos: draws.filter((d) => d.state === "open")
                                .length,
                              Agendados: draws.filter(
                                (d) => d.state === "scheduled",
                              ).length,
                              Encerrados: draws.filter((d) =>
                                ["closed", "finished"].includes(d.state),
                              ).length,
                              Pedidos: data.metrics.orders,
                              ...Object.fromEntries(
                                data.distribution.map((r) => [
                                  stateName(String(r.label)),
                                  r.value,
                                ]),
                              ),
                              Pagamentos: data.metrics.payments,
                              Compradores: data.metrics.buyers,
                              Vendidos: data.metrics.sold,
                              Reservados: draws.reduce(
                                (n, d) => n + d.reserved,
                                0,
                              ),
                              Disponíveis: draws.reduce(
                                (n, d) => n + d.available,
                                0,
                              ),
                            }).map(([k, v]) => (
                              <span key={k}>
                                {k} · {v}
                              </span>
                            ))}
                          </div>
                          <Charts
                            data={data}
                            group={filters.group}
                            change={(group) => change({ group })}
                          />
                          <h2>Sorteios em andamento</h2>
                          {!active.length && <p>Sem sorteios em andamento.</p>}
                          <div className="grid7">
                            {active.map((d) => {
                              const url = "/sorteio/" + d.slug;
                              return (
                                <div className="box7" key={d.id}>
                                  <div className="line7">
                                    {d.cover ? (
                                      <div
                                        className="cover7"
                                        style={{
                                          backgroundImage:
                                            "url(/api/publico/" +
                                            d.slug +
                                            "?imagem=0)",
                                        }}
                                      />
                                    ) : (
                                      <Gift />
                                    )}
                                    <h3>{d.title}</h3>
                                    {d.label}
                                  </div>
                                  <p>
                                    {brl(d.price)} por número · {d.capacity}{" "}
                                    números · {d.scheduled.replace("T", " ")}
                                  </p>
                                  <progress value={d.sold} max={d.capacity} />
                                  <p>
                                    {((100 * d.sold) / d.capacity).toFixed(1)}%
                                    · {d.sold} vendidos · {d.reserved}{" "}
                                    reservados · {d.available} livres
                                  </p>
                                  <p>
                                    Confirmado {brl(d.gross)} · Potencial{" "}
                                    {brl(d.potential)}
                                  </p>
                                  <div className="line7">
                                    <button
                                      onClick={() =>
                                        d.state === "closed"
                                          ? router.push("/apuracao?id=" + d.id)
                                          : navigate(
                                              1,
                                              d.id,
                                              "",
                                              "view:" + d.id,
                                            )
                                      }
                                    >
                                      Gerenciar
                                    </button>
                                    <a
                                      href={url}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Página pública
                                    </a>
                                    <button
                                      onClick={() =>
                                        run(async () => {
                                          await navigator.clipboard.writeText(
                                            location.origin + url,
                                          );
                                          tell("Link copiado");
                                        })
                                      }
                                    >
                                      Copiar link
                                    </button>
                                    <button onClick={() => navigate(2, d.id)}>
                                      Ver pedidos
                                    </button>
                                    <button
                                      onClick={() => {
                                        select(0);
                                        navigate(5, d.id);
                                      }}
                                    >
                                      Relatório
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <div className="grid7">
                            <div className="box7">
                              <h3>Central de alertas</h3>
                              {draws
                                .filter((d) => d.selected && !d.published)
                                .map((d) => (
                                  <button
                                    key={d.id}
                                    onClick={() =>
                                      router.push("/apuracao?id=" + d.id)
                                    }
                                  >
                                    {d.title} ·{" "}
                                    {d.victor
                                      ? "Resultado aguardando publicação"
                                      : "Apresentação em andamento"}{" "}
                                    · {dateTime(d.selected)}
                                  </button>
                                ))}
                              {data.alerts.map((r, i) => (
                                <button
                                  key={i}
                                  onClick={() =>
                                    openOrder(String(r.drawId), String(r.code))
                                  }
                                >
                                  Alta · {r.code} · {r.reason} ·{" "}
                                  {dateTime(Number(r.at))}
                                </button>
                              ))}
                              {data.unmatched.map((r, i) => (
                                <p key={i}>
                                  Alta · Cobrança sem pedido · {r.ref} ·{" "}
                                  {dateTime(+r.at!)}
                                </p>
                              ))}
                              {draws
                                .filter(
                                  (d) =>
                                    d.state === "closed" ||
                                    (d.state === "open" &&
                                      Date.parse(d.scheduled + "-03:00") -
                                        data.now <
                                        172800000),
                                )
                                .map((d) => (
                                  <button
                                    key={d.id}
                                    onClick={() =>
                                      d.state === "closed"
                                        ? router.push("/apuracao?id=" + d.id)
                                        : navigate(1, d.id, "", "view:" + d.id)
                                    }
                                  >
                                    Atenção · {d.title} ·{" "}
                                    {d.state === "closed"
                                      ? d.impediment
                                        ? "Pendências impedem a apuração"
                                        : "Aguardando realização"
                                      : "Data próxima"}{" "}
                                    · {d.scheduled}
                                  </button>
                                ))}
                            </div>
                            <div className="box7">
                              {draws.some((d) => d.victor) && (
                                <h3>Últimos vencedores</h3>
                              )}
                              {draws
                                .filter((d) => d.victor)
                                .sort((a, b) => b.selected - a.selected)
                                .slice(0, 5)
                                .map((d) => (
                                  <p key={d.id}>
                                    {d.title} · {d.victor} ·{" "}
                                    {dateTime(d.selected)}
                                  </p>
                                ))}
                              <h3>Atividades recentes</h3>
                              {!data.activity.length && (
                                <p>Sem atividades no período.</p>
                              )}
                              {data.activity.map((r, i) => (
                                <p key={i}>
                                  {r.title} ·{" "}
                                  {stateName(
                                    String(r.action).replace("pix_", ""),
                                  )}{" "}
                                  {r.code} {r.amount ? brl(r.amount) : ""}
                                  <br />
                                  {dateTime(+r.at!)}
                                </p>
                              ))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="line7">
                            <h3>{data.count} resultados</h3>
                            {["xlsx", "csv", "pdf"].map((f) => (
                              <button key={f} onClick={() => exportFile(f)}>
                                {f.toUpperCase()}
                              </button>
                            ))}
                          </div>
                          {historic?._id && (
                            <a href={"/apuracao?id=" + historic._id}>
                              Abrir apuração e relatório
                            </a>
                          )}
                          {historic && (
                            <div className="box7">
                              <button onClick={() => readHistory(undefined)}>
                                Fechar histórico
                              </button>
                              {Object.entries(historic)
                                .filter(([k]) => !k.startsWith("_"))
                                .map(([k, v]) => (
                                  <p key={k}>
                                    {k} · {display(k, v)}
                                  </p>
                                ))}
                            </div>
                          )}
                          {filters.person && (
                            <div className="grid7">
                              {groups.map((r, i) => (
                                <div key={i} className="box7">
                                  <h3>{r.title}</h3>
                                  <p>
                                    {r.orders} pedidos · {brl(r.gross)}
                                  </p>
                                  <p>
                                    Números confirmados · {r.tickets || "—"}
                                  </p>
                                  {r.prize != null && (
                                    <p>Premiação oficial · {r.prize}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                          {filters.person && (
                            <p>
                              Histórico do participante · consulte cada pedido
                              para ver os números e pagamentos.
                            </p>
                          )}
                          {!data.count && (
                            <p>
                              Nenhum resultado para os filtros selecionados.
                            </p>
                          )}
                          <div className="table7" tabIndex={0}>
                            <table>
                              <thead>
                                <tr>
                                  <th>Consulta</th>
                                  {columns.map((k) => (
                                    <th key={k}>
                                      <button
                                        onClick={() =>
                                          change({
                                            sort: k,
                                            asc:
                                              filters.sort !== k ||
                                              !filters.asc,
                                          })
                                        }
                                      >
                                        {k}{" "}
                                        {filters.sort === k
                                          ? filters.asc
                                            ? "↑"
                                            : "↓"
                                          : "↕"}
                                      </button>
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {data.rows.map((r, i) => (
                                  <tr key={i}>
                                    <td>
                                      {type === 6 ? (
                                        <button onClick={() => readHistory(r)}>
                                          Consultar
                                        </button>
                                      ) : r._person ? (
                                        <button
                                          onClick={() =>
                                            navigate(
                                              2,
                                              filters.draw,
                                              String(r._person),
                                            )
                                          }
                                        >
                                          Histórico
                                        </button>
                                      ) : r.Código ? (
                                        <button
                                          onClick={() =>
                                            openOrder(
                                              String(r._draw),
                                              String(r.Código),
                                            )
                                          }
                                        >
                                          Detalhes
                                        </button>
                                      ) : (
                                        "—"
                                      )}
                                    </td>
                                    {columns.map((k) => (
                                      <td key={k}>
                                        {["Situação", "Conciliação"].includes(k)
                                          ? stateName(String(r[k] || "—"))
                                          : display(k, r[k])}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="line7">
                            <select
                              aria-label="Por página"
                              value={filters.size}
                              onChange={(e) =>
                                change({ size: +e.target.value })
                              }
                            >
                              {[10, 25, 50].map((n) => (
                                <option key={n}>{n}</option>
                              ))}
                            </select>
                            <button
                              disabled={!filters.page}
                              onClick={() => change({ page: filters.page - 1 })}
                            >
                              Anterior
                            </button>
                            {filters.page + 1} /{" "}
                            {Math.max(1, Math.ceil(data.count / filters.size))}
                            <button
                              disabled={
                                (filters.page + 1) * filters.size >= data.count
                              }
                              onClick={() => change({ page: filters.page + 1 })}
                            >
                              Próxima
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </>
              )
            )}
            {detail && (
              <div className="overlay7">
                <div role="dialog" aria-label="Detalhes" className="box7">
                  <button autoFocus onClick={() => inspect(undefined)}>
                    <X />
                    Fechar
                  </button>
                  <h2>{detail.code}</h2>
                  {stateName(detail.status)} · {detail.cpfMask} ·{" "}
                  {detail.phoneMask}
                  <p>
                    {dateTime(detail.created)} · {detail.quantity} números ·{" "}
                    {brl(detail.amount)}
                  </p>
                  <p>{detail.numbers.join(", ")}</p>
                  {detail.paid && <p>Pagamento · {dateTime(detail.paid)}</p>}
                  {detail.pix && (
                    <>
                      <p>
                        {detail.pix.provider} · {stateName(detail.pix.state)} ·{" "}
                        {detail.pix.reason}
                      </p>
                      {detail.pix.history?.map((h, i) => (
                        <p key={i}>
                          {h.action} · {dateTime(h.at)}
                        </p>
                      ))}
                      <button
                        disabled={detail.code.startsWith("S7-")}
                        title={
                          detail.code.startsWith("S7-")
                            ? "Registro histórico simulado sem cobrança externa"
                            : undefined
                        }
                        onClick={() =>
                          run(async () => {
                            await request({
                              action: "numbered",
                              op: "checkPayment",
                              id: detailId,
                              code: detail.code,
                            });
                            openOrder(String(detailId), detail.code);
                            refresh((n) => n + 1);
                          })
                        }
                      >
                        Consultar pagamento
                      </button>
                    </>
                  )}
                  {error && <p>{error}</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
