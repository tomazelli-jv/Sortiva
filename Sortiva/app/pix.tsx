import { useState, useMemo, useRef } from "react";
import Image from "next/image";
import qr from "qrcode-generator";
import { CheckCircle2, Copy, RefreshCw } from "lucide-react";
import { type Order, dateTime } from "./identity";
import { money } from "./numbered";
import { type Info, display } from "./public-model";
export function Pix({
  order,
  check,
  left,
}: {
  order: Order;
  check: () => Promise<void>;
  left: number;
}) {
  const [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const pix = order.pix,
    code = pix?.payload;
  const image = useMemo(() => {
    if (!code) return "";
    if (pix?.image) return "data:image/png;base64," + pix.image;
    const q = qr(0, "M");
    q.addData(code);
    q.make();
    return q.createDataURL(6, 24);
  }, [pix?.image, code]);
  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      say("Código copiado!");
    } catch {
      field.current?.closest("details")?.setAttribute("open", "");
      field.current?.focus();
      field.current?.select();
      say("Selecione Copiar no menu do dispositivo.");
    }
  }
  if (!pix) return <p>Pagamento indisponível neste ambiente.</p>;
  return (
    <div className="payPix">
      <span>
        {pix.provider === "mock" ? "Simulação local" : "Asaas Sandbox"} · Sem
        valor financeiro
      </span>
      <h2>Pagamento via Pix</h2>
      <strong>{money(order.amount)}</strong>
      {code && left > 0 ? (
        <>
          <Image
            unoptimized
            width={196}
            height={196}
            src={image}
            alt="QR Code Pix de homologação"
          />
          <button className="purple" onClick={copy}>
            <Copy size={18} />
            Copiar código Pix
          </button>
          <div role="status">{msg}</div>
          <details>
            <summary>Ver código completo</summary>
            <textarea ref={field} readOnly value={code} />
          </details>
          <p>
            Use apenas o ambiente de testes. Não abra o aplicativo do banco nem
            transfira dinheiro.
          </p>
        </>
      ) : (
        <p>Aguardando conciliação. Os números permanecem protegidos.</p>
      )}
      <p>Aguardando confirmação do pagamento…</p>
      <button
        disabled={busy}
        onClick={async () => {
          wait(true);
          try {
            await check();
            say("Consulta concluída.");
          } catch {
            say("Conexão indisponível. Tente novamente.");
          } finally {
            wait(false);
          }
        }}
      >
        <RefreshCw size={16} />
        Verificar pagamento
      </button>
    </div>
  );
}
export function Receipt({ order, info }: { order: Order; info: Info }) {
  return (
    <div className="payPix receipt">
      <CheckCircle2 size={64} />
      <h2>Pagamento confirmado!</h2>
      <p>
        {order.name} · {info.prize}
      </p>
      <strong>{money(order.amount)}</strong>
      <p>{order.paid && dateTime(order.paid)}</p>
      <h3>
        {order.quantity}{" "}
        {order.quantity === 1 ? "número adquirido" : "números adquiridos"}
      </h3>
      <div className="picks">
        {order.numbers.map((n) => (
          <span key={n}>{display(info, n)}</span>
        ))}
      </div>
      <p>Sorteio previsto para {info.scheduled.replace("T", " ")}</p>
      <details>
        <summary>Consultar pedido</summary>
        {order.code} · {info.title} · {order.cpfMask}
      </details>
      <a className="buyerLink" href="/meus-numeros">
        Meus números
      </a>
    </div>
  );
}
