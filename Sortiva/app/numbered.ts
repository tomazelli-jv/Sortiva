export const empty = {
  title: "",
  description: "",
  cover: "",
  prize: "",
  prizeDescription: "",
  images: [] as string[],
  count: 1000,
  first: 0,
  price: 0,
  min: 1,
  max: 10,
  limit: 0,
  selection: "both",
  opens: "",
  closes: "",
  scheduled: "",
  minutes: 10,
  requireFull: false,
  rules: "",
  instructions: "",
};
export type Config = typeof empty;
export const selections = {
  manual: "Escolha manual",
  random: "Escolha aleatória",
  both: "Ambas as opções",
};
export const states = {
  draft: "Rascunho",
  scheduled: "Agendado",
  open: "Aberto",
  paused: "Pausado",
  closed: "Encerrado",
  drawing: "Em sorteio",
  finished: "Finalizado",
  cancelled: "Cancelado",
};
export type State = keyof typeof states;
export type RecordView = {
  slug: string;
  id: string;
  version: number;
  config: Config;
  state: State;
  available: number;
  reserved: number;
  sold: number;
  blocked: number;
  confirmed: number;
  potential: number;
  locked: boolean;
  impediment?: boolean;
  result?: string;
};
export const actions = {
  edit: "Editar",
  duplicate: "Duplicar",
  pause: "Pausar",
  resume: "Retomar",
  close: "Encerrar",
  cancel: "Cancelar",
  delete: "Excluir rascunho",
  start: "Iniciar sorteio",
};
export type Action = keyof typeof actions;
export const allowed: Record<State, Action[]> = {
  draft: ["edit", "duplicate", "delete"],
  scheduled: ["edit", "duplicate", "pause", "cancel"],
  open: ["edit", "duplicate", "pause", "close", "cancel"],
  paused: ["edit", "duplicate", "resume", "close", "cancel"],
  closed: ["duplicate", "start", "cancel"],
  drawing: [],
  finished: ["duplicate"],
  cancelled: ["duplicate"],
};
export function money(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}
export const timestamp = (v: string) => Date.parse(v + "-03:00");
export function dateBR(v: string) {
  return v
    ? v.slice(0, 10).split("-").reverse().join("/") + " às " + v.slice(11, 16)
    : "—";
}
export const formatNumber = (c: Config, n: number) =>
  String(n).padStart(String(c.first + c.count - 1).length, "0");
export function sequence(c: Config, page: number) {
  const start = page * 50;
  return Array.from(
    { length: Math.min(50, Math.max(0, c.count - start)) },
    (_, i) => formatNumber(c, c.first + start + i),
  );
}
export function status(
  raw: string,
  c: Config,
  ends: number,
  now: number,
): State {
  if (raw === "drawing") return now >= ends ? "finished" : "drawing";
  if (raw === "published" || raw === "paused") {
    if (now >= timestamp(c.closes)) return "closed";
    if (raw === "paused") return "paused";
    return now < timestamp(c.opens) ? "scheduled" : "open";
  }
  return raw as State;
}
export function validate(c: Config, step = -1, draft = false) {
  const check = (i: number) => step === -1 || step === i;
  const range = (n: number, min: number, max: number) =>
    Number.isSafeInteger(n) && n >= min && n <= max;
  const image = (s: string) =>
    typeof s === "string" &&
    s.length <= 220000 &&
    /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(s);
  if (check(0)) {
    if (!c.title.trim() || c.title.length > 80)
      return "Informe o nome do sorteio com até 80 caracteres.";
    if (c.description.length > 2000 || (!draft && !c.description.trim()))
      return "Informe uma descrição com até 2.000 caracteres.";
    if (c.cover && !image(c.cover)) return "Selecione uma capa válida.";
  }
  if (check(1)) {
    if (
      (!draft && !c.prize.trim()) ||
      c.prize.length > 100 ||
      c.prizeDescription.length > 2000
    )
      return "Informe o prêmio e confira os limites de texto.";
    if (c.images.length > 4 || !c.images.every(image))
      return "Use até quatro imagens válidas.";
  }
  if (check(2)) {
    if (!range(c.count, 1, 1000000) || !range(c.first, 0, 999999999))
      return "Use de 1 a 1.000.000 de números e início entre 0 e 999.999.999.";
    if (!range(c.price, draft ? 0 : 1, 999999999))
      return "Informe um valor positivo de até R$ 9.999.999,99.";
    if (
      !range(c.min, 1, c.count) ||
      !range(c.max, c.min, c.count) ||
      !range(c.limit, 0, c.count) ||
      (c.limit > 0 && c.limit < c.max)
    )
      return "Confira mínimo, máximo e limite por participante. O máximo não pode exceder o total nem o limite.";
    if (!Object.hasOwn(selections, c.selection))
      return "Escolha a forma de seleção.";
  }
  if (check(3)) {
    if (!range(c.minutes, 1, 1440))
      return "A reserva deve durar de 1 a 1.440 minutos.";
    const dates = [c.opens, c.closes, c.scheduled];
    if (
      dates.some(
        (v) =>
          !(draft && !v) &&
          (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) ||
            !Number.isFinite(timestamp(v)) ||
            new Date(timestamp(v) - 10800000).toISOString().slice(0, 16) !== v),
      )
    )
      return "Preencha as datas e horários válidos.";
    if (
      timestamp(c.opens) >= timestamp(c.closes) ||
      timestamp(c.closes) > timestamp(c.scheduled)
    )
      return "A abertura deve anteceder o encerramento e o sorteio deve ocorrer a partir do encerramento.";
    if (
      (!draft && !c.rules.trim()) ||
      c.rules.length > 5000 ||
      c.instructions.length > 2000
    )
      return "Informe o regulamento e confira os limites de texto.";
  }
  return "";
}
export function parseConfig(data: unknown): Config | null {
  if (!data || typeof data !== "object") return null;
  const result = { ...empty };
  for (const k of Object.keys(empty) as (keyof Config)[]) {
    const v = (data as Config)[k];
    if (k === "requireFull" && v === undefined) continue;
    if (k === "images" ? !Array.isArray(v) : typeof v !== typeof empty[k])
      return null;
    Object.assign(result, { [k]: typeof v === "string" ? v.trim() : v });
  }
  return result;
}
