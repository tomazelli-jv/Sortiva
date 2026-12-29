import { useState } from "react";
import {
  Wallet,
  Coins,
  Clock,
  Undo2,
  Percent,
  ChartNoAxesCombined,
  ShoppingBag,
  ShieldAlert,
} from "lucide-react";
import { display, type Row, defaults } from "./admin-model";
import { orderStates } from "./identity";
export type Draw7 = {
  victor: string;
  published: number;
  selected: number;
  impediment: number;
  id: string;
  slug: string;
  cover: number;
  title: string;
  state: string;
  label: string;
  scheduled: string;
  capacity: number;
  reserved: number;
  sold: number;
  available: number;
  price: number;
  gross: number;
  potential: number;
  updated: number;
};
export type Data7 = {
  now: number;
  settings: typeof defaults;
  info: Row;
  metrics: Row;
  previous: Row | null;
  draws: Draw7[];
  series: Row[];
  performance: Row[];
  distribution: Row[];
  hours: Row[];
  activity: Row[];
  alerts: Row[];
  unmatched: Row[];
  rows: Row[];
  count: number;
};
const colors = [
  "#b790ff",
  "#48d6b5",
  "#ffad78",
  "#f37da8",
  "#86b4ff",
  "#e7d776",
];
const stats = [
  [
    "gross",
    "Faturamento bruto",
    "Pagamentos confirmados no período, inclusive os devolvidos depois.",
  ],
  [
    "net",
    "Receita líquida",
    "Bruto menos taxas conhecidas e devoluções do período. Não representa lucro.",
  ],
  [
    "fees",
    "Taxas informadas",
    "Somente taxas conhecidas dos pagamentos confirmados.",
  ],
  [
    "pending",
    "Aguardando pagamento",
    "Pedidos criados no período e ainda pendentes.",
  ],
  ["review", "Em análise", "Pedidos da coorte que precisam de revisão."],
  [
    "refunds",
    "Devoluções",
    "Incrementos de devoluções reconhecidos no período.",
  ],
  ["average", "Ticket médio", "Bruto dividido pelos pagamentos confirmados."],
  [
    "conversion",
    "Conversão",
    "Pedidos criados no período que já receberam confirmação.",
  ],
];
export const brl = (v: Row[string]) => display("Valor", v);
export function Metrics({ data }: { data: Data7 }) {
  const m = data.metrics;
  return (
    <>
      <div className="grid7 metrics7">
        {stats.map(([key, title, hint], i) => {
          const Icon = [
              Wallet,
              Coins,
              Percent,
              Clock,
              ShieldAlert,
              Undo2,
              ShoppingBag,
              ChartNoAxesCombined,
            ][i],
            v = m[key],
            prev = Number(data.previous?.[key]),
            delta = prev > 0 && v != null ? (100 * (+v - prev)) / prev : null;
          return (
            <div className="box7" key={key}>
              <div className="line7">
                <Icon />
                {title}
              </div>
              <div className="value7">
                {v == null
                  ? "—"
                  : i === 7
                    ? String(v).replace(".", ",") + "%"
                    : brl(v)}
              </div>
              <details>
                <summary>
                  {(i === 1 || i === 2) && m.missing ? "Provisório · " : ""}
                  {delta == null
                    ? "Sem base comparável"
                    : (delta > 0 ? "+" : "") +
                      delta.toFixed(1).replace(".", ",") +
                      "% vs. anterior"}
                </summary>
                {hint}
              </details>
            </div>
          );
        })}
      </div>
      {!!m.missing && (
        <p>
          {m.missing} pagamento(s) sem taxa conhecida. Valores líquidos
          provisórios.
        </p>
      )}
    </>
  );
}
const labels: Record<string, string> = {
  gross: "Bruto",
  net: "Líquido",
  refunds: "Devoluções",
  sold: "Vendidos",
  value: "Pedidos",
};
export function Charts({
  data,
  group,
  change,
}: {
  data: Data7;
  group: number;
  change: (i: number) => void;
}) {
  const [metric, set] = useState("Vendidos"),
    [hover, focus] = useState(-1);
  function plot(title: string, rows: Row[], keys: string[], mode: string) {
    const values = rows.flatMap((r) => keys.map((k) => Number(r[k]))),
      hi = Math.max(1, ...values),
      lo = Math.min(0, ...values),
      total = values.reduce((x, y) => x + y, 0);
    const fmt = (k: string, v: Row[string]) =>
      ["gross", "net", "refunds", "Bruto"].includes(k)
        ? brl(v)
        : String(v) + (k.endsWith("%") ? "%" : "");
    const desc = (r: Row) =>
      String(r.label ?? "Sem data") +
      " · " +
      keys.map((k) => (labels[k] || k) + " " + fmt(k, r[k])).join(" · ") +
      (mode === "ring" && total
        ? " · " + ((100 * Number(r.value)) / total).toFixed(1) + "%"
        : "");
    const point = (i: number, v: number) => [
      ((i + 0.5) * 600) / rows.length,
      149 - (138 * (v - lo)) / (hi - lo),
    ];
    let start = 0;
    return (
      <div className={"box7 " + (mode === "line" ? "wide7" : "")}>
        <div className="line7">
          <h3>{title}</h3>
          {mode === "line" && (
            <select
              aria-label="Agrupar por"
              value={group}
              onChange={(e) => change(+e.target.value)}
            >
              {["Hora", "Dia", "Semana", "Mês"].map((k, i) => (
                <option key={k} value={i}>
                  {k}
                </option>
              ))}
            </select>
          )}
          {mode === "rank" && (
            <select
              aria-label="Métrica"
              value={metric}
              onChange={(e) => set(e.target.value)}
            >
              {["Vendidos", "Bruto", "Ocupação %"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          )}
        </div>
        {!rows.length || !values.some(Boolean) ? (
          <p>Sem movimentações no período.</p>
        ) : (
          <>
            {mode === "line" ? (
              <>
                <div className="line7">
                  {keys.map((k, i) => (
                    <span key={k} style={{ color: colors[i] }}>
                      ● {labels[k]}
                    </span>
                  ))}
                </div>
                <svg
                  className="plot7"
                  viewBox="0 0 600 160"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={title}
                  onPointerMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    focus(
                      Math.floor(
                        (rows.length * (e.clientX - r.left)) / r.width,
                      ),
                    );
                  }}
                >
                  {[11, 57, 103, 149].map((y) => (
                    <path key={y} d={"M0 " + y + "h600"} stroke="#393547" />
                  ))}
                  {keys.map((k, i) => (
                    <polyline
                      key={k}
                      fill="none"
                      stroke={colors[i]}
                      strokeWidth="2.5"
                      vectorEffect="non-scaling-stroke"
                      points={rows
                        .map((r, j) => point(j, Number(r[k])).join(","))
                        .join(" ")}
                    />
                  ))}
                  {rows.map((r, i) => (
                    <circle
                      key={i}
                      cx={point(i, +r.gross!)[0]}
                      cy={point(i, +r.gross!)[1]}
                      r={rows.length > 100 ? 1 : 3}
                      fill={colors[0]}
                    >
                      <title>{desc(r)}</title>
                    </circle>
                  ))}
                </svg>
                <input
                  aria-label="Consultar ponto"
                  type="range"
                  min={0}
                  max={rows.length - 1}
                  value={rows[hover] ? hover : rows.length - 1}
                  onChange={(e) => focus(+e.target.value)}
                />
                <p aria-live="polite">
                  {desc(rows[hover] || rows[rows.length - 1])}
                </p>
              </>
            ) : (
              <>
                {mode === "ring" && (
                  <div
                    className="ring7"
                    style={{
                      background:
                        "conic-gradient(" +
                        rows
                          .map((r, i) => {
                            const old = start;
                            start += (Number(r.value) * 100) / total;
                            return colors[i] + " " + old + "% " + start + "%";
                          })
                          .join(",") +
                        ")",
                    }}
                  >
                    <div>{total}</div>
                  </div>
                )}
                <div className="bars7">
                  {rows.map((r, i) => (
                    <div key={i} tabIndex={0} title={desc(r)}>
                      {desc(r)}
                      <div
                        style={{
                          background: colors[mode === "ring" ? i : 0],
                          width: (100 * Number(r[keys[0]])) / hi + "%",
                        }}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
            <details>
              <summary>Consultar dados · {rows.length}</summary>
              {rows.map((r, i) => (
                <p key={i}>{desc(r)}</p>
              ))}
            </details>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="grid7">
      {plot(
        "Evolução do faturamento",
        data.series,
        ["gross", "net", "refunds"],
        "line",
      )}
      {plot(
        "Situação dos pedidos",
        data.distribution.map((r) => ({
          ...r,
          label: orderStates[r.label as keyof typeof orderStates],
        })),
        ["value"],
        "ring",
      )}
      {plot(
        "Desempenho por sorteio",
        data.performance.map((r) => ({ ...r, label: r.Sorteio })),
        [metric],
        "rank",
      )}
      {plot("Números vendidos", data.series, ["sold"], "bar")}
      {plot(
        "Pagamentos por hora",
        data.hours.map((r) => ({ ...r, label: r.label + "h" })),
        ["value"],
        "bar",
      )}
    </div>
  );
}
