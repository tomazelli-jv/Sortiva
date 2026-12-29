"use client";
import { orderRequest } from "./order-request";
import { Pix, Receipt } from "./pix";
import Image from "next/image";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  ArrowLeft,
  Check,
  Clock3,
  LockKeyhole,
  Ticket,
  ChevronRight,
} from "lucide-react";
import {
  blankBuyer,
  identify,
  cpfMask,
  phoneMask,
  orderStates,
  clock,
  type Order,
  type Buyer,
} from "./identity";
import { money } from "./numbered";
import { display, type Info, type Browse } from "./public-model";
import "./checkout.css";

type Reply = {
  order?: Order;
  now: number;
  error?: string;
  errors?: Partial<Record<keyof Buyer, string>>;
  unavailable?: number[];
  cancelled?: boolean;
};
async function send(payload: object): Promise<Reply> {
  const started = performance.now();
  const res = await orderRequest("/api/pedidos", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Sortiva": "checkout" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  const data = (await res.json()) as Reply;
  if (data.order) data.now += performance.now() - started;
  return data;
}
export default function Checkout({
  slug,
  info,
  q,
  active,
  change,
  conflict,
}: {
  slug: string;
  info: Info;
  q: Browse;
  active: boolean;
  change: (open: boolean) => void;
  conflict: (numbers: number[], message: string) => void;
}) {
  const [form, update] = useState<Buyer>(blankBuyer),
    [errors, setErrors] = useState<Reply["errors"]>({}),
    [message, say] = useState(""),
    [confirming, confirmData] = useState(false),
    [order, show] = useState<Order>(),
    [left, tick] = useState(0),
    [busy, wait] = useState(false);
  const key = useRef(""),
    lock = useRef(false),
    deadline = useRef(0),
    generation = useRef(0);
  const apply = useCallback(
    (data: Reply) => {
      if (!data.order) return;
      const remaining = Math.max(0, data.order.expires - data.now);
      deadline.current = Math.min(
        deadline.current || Infinity,
        performance.now() + remaining,
      );
      tick(Math.max(0, deadline.current - performance.now()));
      if (data.order.pix) {
        try {
          sessionStorage.setItem("pix:" + slug, data.order.code);
        } catch {}
      }
      show(data.order);
      change(true);
      update(blankBuyer);
      say("");
    },
    [change, slug],
  );
  const code = order?.code;
  const done = !!order && !["pending", "late"].includes(order.status);
  useEffect(() => {
    if (done) return;
    let mounted = true;
    const recover = async () => {
      if (lock.current || document.hidden) return;
      const version = ++generation.current;
      try {
        const read = async () => {
          const current = await send({ op: "recover", slug, code });
          if (!code && !current.order && !current.error) {
            try {
              const saved = sessionStorage.getItem("pix:" + slug);
              if (saved) {
                const previous = await send({
                  op: "recover",
                  slug,
                  code: saved,
                });
                if (previous.order?.status === "paid") return previous;
              }
            } catch {}
          }
          return current;
        };
        const data =
          navigator.locks && !code
            ? await navigator.locks.request("sortiva-session", read)
            : await read();
        if (!mounted || version !== generation.current) return;
        if (data.order) apply(data);
        else if (code)
          say(
            data.error ||
              "Não foi possível recuperar a reserva. Reabra o sorteio.",
          );
      } catch {
        if (mounted && code) say("Sem conexão. Tentando recuperar o pedido…");
      }
    };
    const initial = setTimeout(recover, 0);
    const interval = setInterval(recover, code ? 4000 : 30000);
    const second = setInterval(() => {
      if (code) {
        const ms = deadline.current - performance.now();
        tick(Math.max(0, ms));
        if (ms <= 0 && ms > -1000) void recover();
      }
    }, 1000);
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);
    return () => {
      mounted = false;
      clearTimeout(initial);
      clearInterval(interval);
      clearInterval(second);
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
    };
  }, [slug, code, apply, done]);
  useEffect(() => {
    if (active) window.scrollTo(0, 0);
  }, [active, confirming, code]);
  if (!active) return null;
  const qty = order?.quantity ?? q.manual.length + q.auto,
    unit = order?.unit ?? info.price,
    total = order?.amount ?? qty * unit;
  const numbers = order?.numbers ?? q.manual;
  function setField(k: keyof Buyer, v: string | boolean) {
    key.current = "";
    update((old) => ({ ...old, [k]: v }));
    setErrors((old) => ({ ...old, [k]: undefined }));
    say("");
  }
  function field(
    k: "name" | "phone" | "confirmation" | "email" | "cpf",
    label: string,
  ) {
    const numeric = k !== "email" && k !== "name";
    return (
      <label>
        {label}
        <input
          name={k}
          type={k === "email" ? "email" : numeric ? "tel" : "text"}
          autoComplete={
            k === "name"
              ? "name"
              : k === "phone"
                ? "tel"
                : k === "email"
                  ? "email"
                  : "off"
          }
          inputMode={numeric ? "numeric" : undefined}
          maxLength={k === "email" ? 254 : 120}
          value={form[k]}
          aria-invalid={!!errors?.[k]}
          onChange={(e) =>
            setField(
              k,
              k === "cpf"
                ? cpfMask(e.target.value)
                : numeric
                  ? phoneMask(e.target.value)
                  : e.target.value,
            )
          }
        />
        {errors?.[k] && <span role="alert">{errors[k]}</span>}
      </label>
    );
  }
  function back() {
    key.current = "";
    say("");
    confirmData(false);
    change(false);
  }
  async function submit() {
    if (lock.current) return;
    if (!confirming) {
      const result = identify(form);
      setErrors(result.errors);
      if (!Object.keys(result.errors).length) confirmData(true);
      return;
    }
    lock.current = true;
    wait(true);
    say("");
    generation.current++;
    key.current ||= crypto.randomUUID();
    try {
      const data = await send({
        op: "reserve",
        slug,
        key: key.current,
        buyer: form,
        manual: q.manual,
        auto: q.auto,
        unit,
        total,
        minutes: info.minutes,
        regulation: info.rules,
      });
      if (data.order) {
        apply(data);
        return;
      }
      if (data.unavailable) {
        back();
        conflict(data.unavailable, data.error || "Seleção alterada.");
        return;
      }
      if (data.errors) {
        setErrors(data.errors);
        confirmData(false);
      }
      say(data.error || "Não foi possível confirmar. Tente novamente.");
    } catch {
      say(
        "Conexão interrompida. Tente novamente para recuperar o mesmo pedido.",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function cancel() {
    if (
      !order ||
      lock.current ||
      !confirm(
        "Cancelar a reserva? Os números serão liberados para outras pessoas.",
      )
    )
      return;
    lock.current = true;
    wait(true);
    generation.current++;
    try {
      const r = await send({ op: "cancel", slug, code });
      if (r.cancelled) location.replace(location.pathname);
      else say(r.error || "Não foi possível cancelar.");
    } catch {
      say("Falha de conexão. Confira a situação do pedido.");
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  const step = order ? (order.status === "paid" ? 4 : 3) : 2;
  return (
    <div className="checkout">
      <ol className="checkoutSteps">
        {["Seleção", "Identificação", "Pagamento", "Confirmação"].map(
          (s, i) => (
            <li
              key={s}
              aria-current={step === i + 1 ? "step" : undefined}
              className={step >= i + 1 ? "lit" : ""}
            >
              <span>{step > i + 1 ? <Check size={15} /> : i + 1}</span>
              {s}
            </li>
          ),
        )}
      </ol>
      <div className="checkoutLayout">
        <section className="checkoutSummary">
          <div className="miniPrize">
            {info.images[0] ? (
              <Image
                src={info.images[0]}
                unoptimized
                width={82}
                height={72}
                alt={info.prize}
              />
            ) : (
              <Ticket />
            )}
            <div>
              <h3>{info.title}</h3>
              <p>
                {qty} × {money(unit)}
              </p>
            </div>
          </div>
          <details
            open={typeof window !== "undefined" && window.innerWidth > 850}
          >
            <summary>Ver números · {qty}</summary>
            <div className="picks">
              {numbers.map((n) => (
                <span key={n}>{display(info, n)}</span>
              ))}
            </div>
            {order
              ? order.quantity > order.manualCount && (
                  <p>{order.quantity - order.manualCount} automáticos</p>
                )
              : !!q.auto && <p>{q.auto} automáticos</p>}
          </details>
          <div className="amountLine">
            Total <strong>{money(total)}</strong>
          </div>
        </section>
        <section className="checkoutCard">
          <small className="sandbox">
            <LockKeyhole size={15} />
            Homologação · Use somente dados fictícios
          </small>
          {message && <p role="alert">{message}</p>}
          {!order ? (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <h2>{confirming ? "Confirme seus dados" : "Identificação"}</h2>
              {confirming ? (
                <>
                  <dl>
                    {[
                      ["Nome", form.name],
                      ["CPF", form.cpf],
                      ["WhatsApp", form.phone],
                      ["E-mail", form.email || "Não informado"],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p>
                    Seus números ficarão reservados por {info.minutes} minutos.
                    Use somente dados fictícios. A simulação não movimenta
                    dinheiro.
                  </p>
                </>
              ) : (
                <>
                  {field("name", "Nome completo")}
                  {field("cpf", "CPF")}
                  <div className="phones">
                    {field("phone", "WhatsApp com DDD")}
                    {field("confirmation", "Confirme o WhatsApp")}
                  </div>
                  {field("email", "E-mail (opcional)")}
                  <details>
                    <summary>Regulamento e privacidade</summary>
                    <p>{info.rules}</p>
                    <p>
                      Usamos o CPF para controlar o limite de números. A
                      validação dos dígitos não comprova identidade. Nome e
                      contato identificam o pedido e permitem atendimento.
                      Reservas canceladas ou expiradas têm seus dados de contato
                      removidos após 30 dias.
                    </p>
                  </details>
                  {(["rules", "privacy"] as const).map((k) => (
                    <div key={k}>
                      <label className="consent">
                        <input
                          type="checkbox"
                          name={k}
                          checked={form[k]}
                          onChange={(e) => setField(k, e.target.checked)}
                        />
                        {k === "rules"
                          ? "Li e aceito o regulamento"
                          : "Estou ciente do aviso de privacidade"}
                      </label>
                      {errors?.[k] && <span role="alert">{errors[k]}</span>}
                    </div>
                  ))}
                </>
              )}
              <button className="purple" disabled={busy}>
                {busy
                  ? "Confirmando…"
                  : (confirming ? "Reservar números" : "Conferir dados") +
                    " — " +
                    money(total)}
                <ChevronRight />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => (confirming ? confirmData(false) : back())}
              >
                <ArrowLeft />
                {confirming ? "Editar dados" : "Voltar à seleção"}
              </button>
            </form>
          ) : (
            <>
              {order.status === "late" && (
                <p>Estamos conferindo a cobrança. Não faça outro pagamento.</p>
              )}
              {order.status === "paid" ? (
                <Receipt order={order} info={info} />
              ) : (
                <h2>{orderStates[order.status]}</h2>
              )}
              <p>
                Pedido <strong className="orderRef">{order.code}</strong>
              </p>
              {(order.status === "pending" ||
                order.pix?.state === "pending") && (
                <div
                  className="countdown"
                  data-urgency={
                    left <= 30000 ? "high" : left <= 120000 ? "low" : "normal"
                  }
                >
                  <Clock3 />
                  Seus números estão reservados por
                  <strong>{clock(left)}</strong>
                  {!left && <span>Verificando a expiração…</span>}
                </div>
              )}
              <p>
                {order.name} · {order.cpfMask} · {order.phoneMask}
              </p>
              {order.status === "pending" || order.pix?.state === "pending" ? (
                <>
                  <Pix
                    order={order}
                    left={left}
                    check={async () => {
                      const r = await send({ op: "verify", slug, code });
                      if (!r.order) throw Error();
                      apply(r);
                    }}
                  />{" "}
                  <button
                    disabled={busy || !left || order.status !== "pending"}
                    onClick={cancel}
                  >
                    Cancelar reserva
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    try {
                      sessionStorage.removeItem("pix:" + slug);
                    } catch {}
                    location.replace(location.pathname);
                  }}
                >
                  Voltar ao sorteio
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
