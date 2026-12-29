import { useState, useEffect, useCallback } from "react";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { type Order, clock, dateTime, orderStates } from "./identity";
import { type RecordView, money, formatNumber } from "./numbered";
import "./checkout.css";
type Results = {
  unmatched: { externalId: string; kind: string; at: number }[];
  payments: {
    provider: string;
    n: number;
    paid: number;
    gross: number;
    fees: number | null;
    net: number | null;
    missing: number;
    pending: number;
    review: number;
    refunds: number;
  }[];
  items: Order[];
  count: number;
  totals: { status: string; n: number; amount: number }[];
  now: number;
  order: Order;
};
export default function Orders({
  item,
  secret,
  exit,
}: {
  item: RecordView;
  secret: string;
  exit: () => void;
}) {
  const [filters, set] = useState({
      state: "",
      from: "",
      to: "",
      search: "",
      page: 0,
    }),
    [data, show] = useState<Results>(),
    [detail, inspect] = useState<Order>(),
    [error, warn] = useState(""),
    [revision, refresh] = useState(0),
    [now, tick] = useState(0),
    [busy, wait] = useState(false),
    [stats, summary] = useState(item);
  const api = useCallback(
    async (op: string, params: object) => {
      const res = await fetch("/api", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Key": "Bearer " + secret,
        },
        body: JSON.stringify({
          action: "numbered",
          op,
          id: item.id,
          ...params,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const payload = (await res.json()) as Results & {
        error: string;
        item: RecordView;
      };
      if (!res.ok) throw Error(payload.error);
      return payload;
    },
    [item.id, secret],
  );
  const code = detail?.code;
  useEffect(() => {
    let valid = true,
      running = false,
      last = 0,
      server = 0;
    async function read() {
      if (running || document.hidden) return;
      running = true;
      try {
        const result = (await api("orders", filters)) as Results;
        const view = await api("view", {});
        const selected = code ? await api("detail", { code }) : null;
        if (!valid) return;
        last = performance.now();
        server = result.now;
        tick(server);
        show(result);
        summary(view.item);
        if (selected) inspect(selected.order);
        warn("");
      } catch {
        if (valid)
          warn(
            "Não foi possível atualizar os pedidos. Confira os filtros e a conexão.",
          );
      } finally {
        running = false;
      }
    }
    const start = setTimeout(read, 220),
      timer = setInterval(read, 6000),
      second = setInterval(() => {
        if (last) tick(server + performance.now() - last);
      }, 1000);
    return () => {
      valid = false;
      clearTimeout(start);
      clearInterval(timer);
      clearInterval(second);
    };
  }, [filters, api, revision, code]);
  async function cancel(code: string) {
    if (
      busy ||
      !confirm(
        "Cancelar esta reserva e liberar os números para outros compradores?",
      )
    )
      return;
    wait(true);
    try {
      await api("cancelOrder", { code });
      inspect(undefined);
      refresh((i) => i + 1);
    } catch {
      warn("Reserva indisponível para cancelamento.");
    } finally {
      wait(false);
    }
  }
  const total = (status: string) =>
    data?.totals.find((t) => t.status === status) ?? { n: 0, amount: 0 };
  const info = [
    ["Total de pedidos", data?.totals.reduce((s, t) => s + t.n, 0)],
    ["Aguardando", total("pending").n],
    ["Pagos", total("paid").n],
    ["Expirados", total("expired").n],
    ["Cancelados", total("cancelled").n],
    ["Em análise", total("late").n],
    ["Disponíveis", stats.available],
    ["Reservados", stats.reserved],
    ["Vendidos", stats.sold],
    ["Valor pendente", money(total("pending").amount)],
    ["Recebido", money(total("paid").amount)],
  ];
  const remaining = (o: Order) =>
    o.status === "pending" ? clock(o.expires - now) : "—";
  return (
    <section className="numbered orderList">
      <button onClick={() => (detail ? inspect(undefined) : exit())}>
        <ArrowLeft />
        Voltar
      </button>
      <h1>Pedidos</h1>
      <p>{item.config.title} · Totais gerais incluem registros anteriores</p>
      {error && <p role="alert">{error}</p>}
      {detail ? (
        <div className="checkoutCard">
          <h2>{detail.code}</h2>
          <p>
            {orderStates[detail.status]} · {remaining(detail)}
          </p>
          <p>
            {detail.name} · {detail.cpfMask} · {detail.phoneMask}
          </p>
          <p>
            {dateTime(detail.created)} · {detail.quantity} ×{" "}
            {money(detail.unit)}
          </p>
          <strong>{money(detail.amount)}</strong>
          <p>Vencimento: {dateTime(detail.expires)}</p>
          <p>
            Aceite: {dateTime(detail.accepted)} · Regulamento{" "}
            {detail.ruleVersion.slice(0, 12)}
          </p>
          {detail.cancelled && (
            <p>Cancelamento: {dateTime(detail.cancelled)}</p>
          )}
          {detail.pix && (
            <div className="pixHistory">
              <h3>
                Pix ·{" "}
                {detail.pix.provider === "mock" ? "Simulador" : "Asaas Sandbox"}
              </h3>
              <p>
                {detail.pix.externalId} · {detail.pix.state}
              </p>
              <p>
                Bruto {money(detail.amount)} · Taxa{" "}
                {detail.pix.net == null || detail.pix.gross == null
                  ? "—"
                  : money(detail.pix.gross - detail.pix.net)}{" "}
                · Líquido {detail.pix.net == null ? "—" : money(detail.pix.net)}
              </p>
              {detail.paid && <p>Confirmação em {dateTime(detail.paid)}</p>}
              <p>
                Última consulta{" "}
                {detail.pix.checked ? dateTime(detail.pix.checked) : "pendente"}
              </p>
              {detail.pix.reason && <p role="alert">{detail.pix.reason}</p>}
              <button
                disabled={busy}
                onClick={async () => {
                  wait(true);
                  try {
                    await api("checkPayment", { code: detail.code });
                    refresh((i) => i + 1);
                  } catch {
                    warn("Consulta indisponível.");
                  } finally {
                    wait(false);
                  }
                }}
              >
                Consultar pagamento
              </button>
              <details open>
                <summary>Movimentações e notificações</summary>
                {detail.pix.history.map((h, i) => (
                  <p key={i}>
                    {dateTime(h.at)} · {h.action}
                  </p>
                ))}
                {detail.pix.events.map((e, i) => (
                  <p key={i}>
                    {dateTime(e.verifiedAt)} · {e.kind} ·{" "}
                    {e.handledAt ? "processado" : "pendente"}
                  </p>
                ))}
              </details>
            </div>
          )}
          <div className="ticketList">
            {detail.numbers.map((n) => (
              <span key={n}>{formatNumber(item.config, n)}</span>
            ))}
          </div>
          {detail.status === "pending" && (
            <button disabled={busy} onClick={() => cancel(detail.code)}>
              Cancelar reserva
            </button>
          )}
        </div>
      ) : (
        <>
          {data && (
            <dl className="metrics4">
              {info.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {data?.payments?.map((p) => (
            <div key={p.provider}>
              <h3>
                {p.provider === "mock" ? "Pix simulado" : "Asaas Sandbox"} · sem
                registros antigos
              </h3>
              <dl className="metrics4">
                {[
                  ["Bruto", money(p.gross)],
                  ["Taxas conhecidas", p.fees == null ? "—" : money(p.fees)],
                  [
                    p.missing ? "Líquido provisório" : "Líquido",
                    p.net == null ? "—" : money(p.net),
                  ],
                  ["Pendente", money(p.pending)],
                  ["Em análise", money(p.review)],
                  ["Devolvido", money(p.refunds)],
                  ["Confirmados", p.paid],
                  ["Conversão", ((100 * p.paid) / p.n).toFixed(1) + "%"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
          {!!data?.unmatched?.length && (
            <details>
              <summary>Notificações sem pedido na conta · analisar</summary>
              {data.unmatched.map((e, i) => (
                <p key={i}>
                  {dateTime(e.at)} · {e.externalId} · {e.kind}
                </p>
              ))}
            </details>
          )}
          <div className="orderFilters">
            <label>
              <Search size={16} />
              Buscar
              <input
                type="search"
                placeholder="Nome ou código"
                value={filters.search}
                onChange={(e) =>
                  set({ ...filters, search: e.target.value, page: 0 })
                }
              />
            </label>
            <label>
              Situação
              <select
                value={filters.state}
                onChange={(e) =>
                  set({ ...filters, state: e.target.value, page: 0 })
                }
              >
                <option value="">Todas</option>
                {Object.entries(orderStates).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {(["from", "to"] as const).map((k) => (
              <label key={k}>
                {k === "from" ? "De" : "Até"}
                <input
                  type="date"
                  value={filters[k]}
                  onChange={(e) =>
                    set({ ...filters, [k]: e.target.value, page: 0 })
                  }
                />
              </label>
            ))}
          </div>
          {!data ? (
            <p>Carregando pedidos…</p>
          ) : !data.items.length ? (
            <p>Nenhum pedido encontrado.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Comprador</th>
                  <th>Valor</th>
                  <th>Situação</th>
                  <th>Consulta</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.code}>
                    <td>
                      {o.code}
                      <small>{dateTime(o.created)}</small>
                    </td>
                    <td>
                      {o.name}
                      <small>
                        {o.cpfMask} · {o.phoneMask}
                      </small>
                    </td>
                    <td>
                      {money(o.amount)}
                      <small>{o.quantity} números</small>
                      {o.net != null && o.gross != null && (
                        <small>
                          Taxa {money(o.gross - o.net)} · Líquido {money(o.net)}
                        </small>
                      )}
                      {o.paid && <small>{dateTime(o.paid)}</small>}
                    </td>
                    <td>
                      {o.paymentState === "review"
                        ? "Em análise"
                        : orderStates[o.status]}
                      {o.externalId && (
                        <small style={{ overflowWrap: "anywhere" }}>
                          {o.externalId}
                        </small>
                      )}
                      <small>{remaining(o)}</small>
                    </td>
                    <td>
                      <button
                        onClick={async () => {
                          try {
                            inspect(
                              (await api("detail", { code: o.code })).order,
                            );
                          } catch {
                            warn("Pedido indisponível.");
                          }
                        }}
                      >
                        Detalhes
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data && (
            <div className="pager">
              <button
                disabled={!filters.page}
                onClick={() => set({ ...filters, page: filters.page - 1 })}
              >
                <ArrowLeft />
              </button>
              {filters.page + 1} / {Math.max(1, Math.ceil(data.count / 10))}
              <button
                disabled={(filters.page + 1) * 10 >= data.count}
                onClick={() => set({ ...filters, page: filters.page + 1 })}
              >
                <ArrowRight />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
