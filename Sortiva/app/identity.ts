export const blankBuyer = {
  name: "",
  cpf: "",
  phone: "",
  confirmation: "",
  email: "",
  rules: false,
  privacy: false,
};
export type Buyer = typeof blankBuyer;
export const orderStates = {
  pending: "Aguardando pagamento",
  paid: "Pago",
  expired: "Expirado",
  cancelled: "Cancelado",
  late: "Em análise",
  refunded: "Reembolsado",
};
export type Order = {
  paymentState?: string;
  externalId?: string;
  net?: number;
  gross?: number;
  pix?: {
    state: string;
    provider: string;
    image?: string;
    payload?: string;
    gross: number | null;
    net: number | null;
    refunded: number;
    checked: number;
    reason: string;
    externalId: string;
    events: { kind: string; verifiedAt: number; handledAt: number }[];
    history: { action: string; at: number }[];
  };
  code: string;
  status: keyof typeof orderStates;
  created: number;
  expires: number;
  paid: number | null;
  cancelled: number | null;
  name: string;
  cpfMask: string;
  phoneMask: string;
  quantity: number;
  unit: number;
  amount: number;
  numbers: number[];
  manualCount: number;
  mode: string;
  accepted: number;
  ruleVersion: string;
};
export const digits = (v: string) => v.replace(/\D/g, "");
export const cpfMask = (v: string) =>
  digits(v)
    .slice(0, 11)
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2")
    .replace(/^(\d{3})-(\d{1,2})$/, "$1.$2");
export function phoneMask(v: string) {
  let d = digits(v);
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  return !d
    ? ""
    : "(" +
        d.slice(0, 2) +
        (d.length > 2 ? ") " + d.slice(2, 7) : "") +
        (d.length > 7 ? "-" + d.slice(7) : "");
}
export function validCpf(s: string) {
  if (!/^\d{11}$/.test(s) || /^(\d)\1+$/.test(s)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(s[i]) * (len + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(s[len])) return false;
  }
  return true;
}
function phone(v: string) {
  const d = digits(v);
  return d.length === 13 && d.startsWith("55") ? d.slice(2) : d;
}
export function identify(data: unknown) {
  const b = (data ?? {}) as Partial<Buyer>;
  const text = (k: keyof Buyer) =>
    typeof b[k] === "string" ? String(b[k]).trim() : "";
  const name = text("name").normalize("NFC").replace(/\s+/g, " "),
    cpf = digits(text("cpf")),
    mobile = phone(text("phone")),
    email = text("email").toLowerCase();
  const errors: Partial<Record<keyof Buyer, string>> = {};
  if (
    name.length > 120 ||
    !/^\p{L}[\p{L}\p{M}'’-]*(?: [\p{L}][\p{L}\p{M}'’-]*)+$/u.test(name)
  )
    errors.name = "Informe nome e sobrenome.";
  if (!/^[0-9.\-]+$/.test(text("cpf")) || !validCpf(cpf))
    errors.cpf = "Confira os dígitos do CPF.";
  if (
    !/^[+()0-9 -]+$/.test(text("phone")) ||
    !/^([1][1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9\d{8}$/.test(
      mobile,
    ) ||
    /^(\d)\1+$/.test(mobile.slice(2))
  )
    errors.phone = "Informe um celular brasileiro com DDD.";
  if (
    !mobile ||
    !/^[-+()0-9 ]+$/.test(text("confirmation")) ||
    phone(text("confirmation")) !== mobile
  )
    errors.confirmation = "Os números de WhatsApp devem coincidir.";
  if (
    email &&
    (email.length > 254 || !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email))
  )
    errors.email = "Informe um e-mail válido.";
  if (b.rules !== true) errors.rules = "Aceite o regulamento para continuar.";
  if (b.privacy !== true) errors.privacy = "Confirme a leitura do aviso.";
  return { errors, person: { name, cpf, phone: mobile, email } };
}
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(s / 60), s % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
export function dateTime(ms: number) {
  return new Date(ms).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
}
