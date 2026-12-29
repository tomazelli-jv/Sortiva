import { dateBR, states, type Config, type State } from "./numbered";
export type Info = Pick<
  Config,
  | "title"
  | "description"
  | "prize"
  | "prizeDescription"
  | "count"
  | "first"
  | "price"
  | "min"
  | "max"
  | "limit"
  | "selection"
  | "opens"
  | "closes"
  | "scheduled"
  | "rules"
  | "instructions"
  | "minutes"
> & {
  images: string[];
  state: State;
  sold: number;
  available: number;
  reserved: number;
  winner?: number;
  winnerName?: string;
};
export type Availability = "available" | "blocked" | "sold" | "reserved";
export const labels = {
  available: "Disponível",
  chosen: "Selecionado",
  reserved: "Reservado",
  sold: "Vendido",
  blocked: "Bloqueado",
};
export const display = (c: Info, n: number) =>
  String(n).padStart(String(c.first + c.count - 1).length, "0");
export const capacity = (c: Info) =>
  Math.min(c.max, c.limit || c.max, c.available);
export function notice(c: Info) {
  if (c.state === "scheduled")
    return "Abertura em " + dateBR(c.opens) + " (Brasília).";
  if (c.state === "finished")
    return c.winner != null
      ? "Número vencedor · " + display(c, c.winner)
      : "Sorteio finalizado.";
  if (c.state !== "open")
    return (
      {
        draft: "Pré-visualização privada do rascunho.",
        paused: "Participações temporariamente suspensas.",
        closed: "Participações encerradas.",
        cancelled: "Este sorteio foi cancelado.",
        drawing: "Sorteio em andamento.",
      }[c.state] || states[c.state]
    );
  if (c.sold === c.count) return "Esgotado. Todos os números foram vendidos.";
  if (c.available < c.min)
    return c.reserved
      ? "Números temporariamente reservados. Aguarde a liberação."
      : "Não há números disponíveis suficientes para um pedido.";
  return "";
}
export type Browse = {
  page: number;
  size: number;
  manual: number[];
  auto: number;
  filter: "all" | "free" | "selected";
  review: boolean;
  search?: number;
};
export type Answer = {
  info: Info;
  unavailable: number[];
  cells: { n: number; state: Availability }[];
  total?: number;
  sample?: number[];
  error?: string;
};
export function validRequest(v: Browse, c: Info) {
  const inside = (n: number) =>
    Number.isSafeInteger(n) && n >= c.first && n < c.first + c.count;
  return (
    !!v &&
    [30, 50].includes(v.size) &&
    Number.isSafeInteger(v.page) &&
    v.page >= 0 &&
    v.page < Math.ceil(c.count / v.size) &&
    ["all", "free", "selected"].includes(v.filter) &&
    typeof v.review === "boolean" &&
    Array.isArray(v.manual) &&
    v.manual.length <= c.max &&
    v.manual.every(inside) &&
    new Set(v.manual).size === v.manual.length &&
    Number.isSafeInteger(v.auto) &&
    v.auto >= 0 &&
    v.auto + v.manual.length <= Math.min(c.max, c.limit || c.max) &&
    (v.search === undefined ||
      (inside(v.search) &&
        Math.floor((v.search - c.first) / v.size) === v.page)) &&
    (c.selection !== "random" ||
      (!v.manual.length && v.search === undefined && v.filter === "all")) &&
    (c.selection !== "manual" || !v.auto)
  );
}
// Sample ranks uniformly without replacement, then skip occupied positions.
export function sampleAvailable(
  first: number,
  count: number,
  excluded: number[],
  quantity: number,
) {
  const sorted = [...new Set(excluded)].sort((a, b) => a - b);
  const free = count - sorted.length;
  const picks = new Set<number>();
  for (let i = free - Math.min(quantity, free); i < free; i++) {
    let x;
    do {
      x = crypto.getRandomValues(new Uint32Array(1))[0];
    } while (x >= 2 ** 32 - (2 ** 32 % (i + 1)));
    const k = x % (i + 1);
    picks.add(picks.has(k) ? i : k);
  }
  let skipped = 0;
  return [...picks]
    .sort((a, b) => a - b)
    .map((rank) => {
      while (
        skipped < sorted.length &&
        sorted[skipped] <= first + rank + skipped
      )
        skipped++;
      return first + rank + skipped;
    });
}
