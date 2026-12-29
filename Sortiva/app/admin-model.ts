export const reports = [
  "Vendas",
  "Pedidos",
  "Participantes",
  "Desempenho dos sorteios",
  "Conciliação financeira",
  "Números",
  "Histórico",
];
export const tabs = [
  "Visão geral",
  "Transações",
  "Pagamentos pendentes",
  "Conciliação",
  "Devoluções",
  "Divergências",
];
export const periods = [
  "Hoje",
  "Ontem",
  "Últimos 7 dias",
  "Últimos 30 dias",
  "Mês atual",
  "Mês anterior",
  "Todo o período",
  "Personalizado",
];
export const defaults = {
  organizer: "Sortiva",
  logo: "",
  phone: "",
  email: "",
  timezone: "America/Sao_Paulo",
  minutes: "10",
  contact: "",
  rules: "",
};
export const settingLabels = [
  "Organizador",
  "Logotipo (URL HTTPS)",
  "WhatsApp",
  "E-mail",
  "Fuso horário",
  "Reserva em minutos",
  "Contato público",
  "Regulamento padrão",
];
export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export const monetary = [
  "Bruto",
  "Taxas",
  "Líquido",
  "Valor",
  "Devoluções",
  "Potencial",
  "Pago",
  "Taxa",
];
export const dates = [
  "Criação",
  "Pagamento",
  "Primeira compra",
  "Última compra",
  "Reserva",
  "Confirmação",
  "Realização",
  "Publicação",
  "Devolução",
  "Verificação",
];
const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const clock = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Sao_Paulo",
});
export function display(k: string, v: Cell) {
  if (v == null) return "—";
  if (monetary.includes(k)) return currency.format(Number(v) / 100);
  if (dates.includes(k)) return clock.format(+v);
  return String(v);
}
export function period(i: number, now: number, from: string, to: string) {
  const day = 86400000,
    offset = 10800000,
    today = Math.floor((now - offset) / day) * day + offset,
    d = new Date(today - offset);
  const month = (n: number) =>
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1) + offset;
  const parse = (s: string) =>
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
      ? Date.parse(s) + offset
      : NaN;
  const a = [
      today,
      today - day,
      today - 6 * day,
      today - 29 * day,
      month(0),
      month(-1),
      0,
      parse(from),
    ][i],
    b = [
      now + 1,
      today,
      now + 1,
      now + 1,
      now + 1,
      month(0),
      now + 1,
      parse(to) + day,
    ][i];
  return [a, b];
}
