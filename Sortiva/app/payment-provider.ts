export type Settings = {
  SORTIVA_STAGE?: string;
  PAYMENT_ENVIRONMENT?: string;
  PAYMENT_PROVIDER?: string;
  ASAAS_API_KEY?: string;
  ASAAS_WEBHOOK_TOKEN?: string;
  ASAAS_ACCOUNT_ID?: string;
  LOCAL_PIX?: string;
};
type Customer = { name: string; cpf: string };
type Payment = {
  id: string;
  ref: string;
  customer: string;
  amount: number;
  net: number | null;
  status: string;
  refund: number;
  paid?: number;
  valid: boolean;
};
export interface Provider {
  name: string;
  customer: (ref: string, person: Customer) => Promise<string>;
  create: (
    ref: string,
    customer: string,
    value: number,
    expires: number,
  ) => Promise<string>;
  locate: (ref: string) => Promise<string | null>;
  read: (id: string) => Promise<Payment>;
  qr: (
    id: string,
  ) => Promise<{ payload: string; image: string | null; until: string | null }>;
  close: (id: string) => Promise<void>;
}
export function provider(
  db: D1Database,
  s: Settings,
  host = "",
): Provider | undefined {
  if (s.SORTIVA_STAGE !== "homologacao") return;
  if (
    s.PAYMENT_PROVIDER === "mock" &&
    s.LOCAL_PIX === "isolated-demo" &&
    s.PAYMENT_ENVIRONMENT === "local" &&
    ["127.0.0.1", "localhost"].includes(host)
  )
    return mock(db);
  if (
    s.PAYMENT_PROVIDER === "asaas" &&
    s.PAYMENT_ENVIRONMENT === "sandbox" &&
    s.ASAAS_API_KEY?.startsWith("$aact_hmlg_") &&
    s.ASAAS_WEBHOOK_TOKEN &&
    s.ASAAS_WEBHOOK_TOKEN.length >= 32
  )
    return asaas(s.ASAAS_API_KEY);
}
function mock(db: D1Database): Provider {
  return {
    name: "mock",
    customer: async (ref) => "test_" + ref,
    async create(ref, customer, value) {
      const id = "sim_" + crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO pix_mock(ref,id,value,status) VALUES(?,?,?,'PENDING')",
        )
        .bind(ref, id, value)
        .run();
      return id;
    },
    locate: (ref) =>
      db
        .prepare("SELECT id FROM pix_mock WHERE ref=?")
        .bind(ref)
        .first<string>("id"),
    async read(id) {
      const p = await db
        .prepare("SELECT * FROM pix_mock WHERE id=?")
        .bind(id)
        .first<{
          ref: string;
          value: number;
          status: string;
          paid: number;
          offline: number;
        }>();
      if (!p || p.offline) throw Error("offline");
      const customer = await db
        .prepare("SELECT customer FROM pix_control WHERE orderId=?")
        .bind(p.ref)
        .first<string>("customer");
      return {
        id,
        ref: p.ref,
        customer: customer || "",
        amount: p.value,
        status: p.status,
        net: p.value - 10,
        valid: true,
        paid: p.paid,
        refund:
          p.status === "REFUNDED" ? p.value : p.status === "PARTIAL" ? 1 : 0,
      };
    },
    qr: async (id) => ({
      payload: "SORTIVA-TESTE-SEM-VALOR-" + id,
      image: null,
      until: null,
    }),
    async close(id) {
      await db
        .prepare(
          "UPDATE pix_mock SET status='DELETED' WHERE id=? AND status='PENDING' AND offline=0",
        )
        .bind(id)
        .run();
    },
  };
}
type Result = {
  id: string;
  data: Result[];
  hasMore: boolean;
  externalReference: string;
  customer: string;
  billingType: string;
  currency?: string;
  value: number;
  netValue: number | null;
  status: string;
  deleted: boolean;
  refunds?: { status: string; value: number }[];
  encodedImage: string;
  payload: string;
  expirationDate: string;
};
const cents = (v: number) =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  Math.abs(v * 100 - Math.round(v * 100)) < 0.00001
    ? Math.round(v * 100)
    : -1;
function asaas(key: string): Provider {
  async function call(
    path: string,
    body?: object,
    method = body ? "POST" : "GET",
  ) {
    const res = await fetch("https://api-sandbox.asaas.com/v3/" + path, {
      method,
      headers: {
        access_token: key,
        "Content-Type": "application/json",
        "User-Agent": "Sortiva-Sandbox/1.0",
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) throw Error("provider");
    return (await res.json()) as Result;
  }
  async function lookup(path: string, ref: string) {
    const list = await call(
      path + "?externalReference=" + encodeURIComponent(ref),
    );
    if (
      list.hasMore ||
      list.data.length > 1 ||
      list.data.some((x) => x.externalReference !== ref)
    )
      throw Error("ambiguous");
    return list.data[0]?.id ?? null;
  }
  const path = (id: string) => "payments/" + encodeURIComponent(id);
  return {
    name: "asaas",
    async customer(ref, p) {
      return (
        (await lookup("customers", ref)) ??
        (
          await call("customers", {
            name: p.name,
            cpfCnpj: p.cpf,
            externalReference: ref,
            notificationDisabled: true,
          })
        ).id
      );
    },
    async create(ref, customer, value, expires) {
      const dueDate = new Date(expires - 10800000).toISOString().slice(0, 10);
      return (
        await call("payments", {
          customer,
          billingType: "PIX",
          value: value / 100,
          dueDate,
          externalReference: ref,
        })
      ).id;
    },
    locate: (ref) => lookup("payments", ref),
    async read(id) {
      const p = await call(path(id));
      const refunds = p.refunds ?? [];
      return {
        id: p.id,
        ref: p.externalReference,
        customer: p.customer,
        valid:
          p.billingType === "PIX" &&
          (!p.currency || p.currency === "BRL") &&
          !refunds.some((r) => r.status !== "DONE" || cents(r.value) <= 0),
        amount: cents(p.value),
        net: p.netValue == null ? null : cents(p.netValue),
        status: p.deleted ? "DELETED" : p.status,
        refund: refunds.reduce((a, r) => a + cents(r.value), 0),
      };
    },
    async qr(id) {
      const r = await call(path(id) + "/pixQrCode");
      if (
        !r.payload ||
        !r.encodedImage ||
        !/^[a-zA-Z0-9+/=]+$/.test(r.encodedImage)
      )
        throw Error("qr");
      return {
        payload: r.payload,
        image: r.encodedImage,
        until: r.expirationDate || null,
      };
    },
    async close(id) {
      await call(path(id), undefined, "DELETE");
    },
  };
}
