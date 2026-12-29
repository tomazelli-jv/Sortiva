import Image from "next/image";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Save,
  Ticket,
  X,
} from "lucide-react";
import {
  empty,
  validate,
  money,
  formatNumber,
  selections,
  dateBR,
  type Config,
  type RecordView,
} from "./numbered";
const steps = [
  "Informações gerais",
  "Prêmios e imagens",
  "Números e valores",
  "Datas e regras",
  "Revisão e confirmação",
];
async function convert(file: File) {
  if (
    !/^image\/(jpeg|png|webp)$/.test(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw Error("Envie JPG, PNG ou WebP de até 8 MB.");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.65, 0.45, 0.3]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= 220000) return url;
  }
  throw Error("Use uma imagem com resolução menor.");
}
export function Projection({ c }: { c: Config }) {
  return (
    <div className="projection">
      <Ticket />
      <div>
        <span>Arrecadação potencial</span>
        <strong>{money(c.count * c.price)}</strong>
      </div>
      <span>
        {c.count.toLocaleString("pt-BR")} × {money(c.price)}
      </span>
    </div>
  );
}
export function Summary({ c }: { c: Config }) {
  const pairs = [
    ["Nome do sorteio", c.title],
    ["Descrição", c.description],
    ["Prêmio", c.prize],
    ["Descrição do prêmio", c.prizeDescription],
    [
      "Faixa",
      formatNumber(c, c.first) + " a " + formatNumber(c, c.first + c.count - 1),
    ],
    ["Total de números", c.count],
    ["Preço unitário", money(c.price)],
    ["Por pedido", c.min + " a " + c.max],
    ["Limite por participante", c.limit || "Sem limite adicional"],
    ["Seleção", selections[c.selection as keyof typeof selections]],
    ["Abertura", dateBR(c.opens)],
    ["Encerramento", dateBR(c.closes)],
    ["Sorteio previsto", dateBR(c.scheduled)],
    ["Tempo de reserva", c.minutes + " min"],
    ["Venda integral obrigatória", c.requireFull ? "Sim" : "Não"],
    ["Regulamento", c.rules],
    ["Instruções adicionais", c.instructions],
  ];
  return (
    <>
      <div className="photos">
        {[c.cover, ...c.images].map(
          (url, i) =>
            url && (
              <Image
                unoptimized
                width={122}
                height={88}
                key={i}
                src={url}
                alt={i ? "Prêmio " + i : "Capa"}
              />
            ),
        )}
      </div>
      <dl className="ngrid">
        {pairs.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "—"}</dd>
          </div>
        ))}
      </dl>
      <Projection c={c} />
    </>
  );
}
export default function Wizard({
  item,
  back,
  save,
  busy,
}: {
  item?: RecordView;
  back: () => void;
  save: (c: Config, draft: boolean) => void;
  busy: boolean;
}) {
  const [c, set] = useState<Config>(
      () =>
        item?.config ?? {
          ...empty,
          ...JSON.parse(sessionStorage.getItem("sortivaDefaults") || "{}"),
        },
    ),
    [step, go] = useState(0),
    [error, warn] = useState(""),
    [loading, load] = useState(false);
  function update(k: keyof Config, v: string | number | string[]) {
    set((old) => ({ ...old, [k]: v }));
    warn("");
  }
  function text(k: keyof Config, label: string, max = 0, multi = false) {
    const props = {
      name: k,
      value: String(c[k]),
      maxLength: max || undefined,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => update(k, e.target.value),
    };
    return (
      <label>
        {label}
        {multi ? <textarea {...props} rows={3} /> : <input {...props} />}
      </label>
    );
  }
  function number(k: keyof Config, label: string) {
    return (
      <label>
        {label}
        <input
          name={k}
          type="number"
          min={0}
          step={1}
          value={c[k] === 0 && k !== "first" ? "" : String(c[k])}
          onChange={(e) => update(k, Number(e.target.value))}
        />
      </label>
    );
  }
  function date(k: keyof Config, label: string) {
    return (
      <label>
        {label}
        <input
          name={k}
          type="datetime-local"
          lang="pt-BR"
          disabled={
            k === "opens" && !!item && ["open", "paused"].includes(item.state)
          }
          value={String(c[k])}
          onChange={(e) => update(k, e.target.value)}
        />
        <small>{dateBR(String(c[k]))}</small>
      </label>
    );
  }
  function photos(cover: boolean) {
    const urls = cover ? (c.cover ? [c.cover] : []) : c.images;
    return (
      <div className="wide">
        <div className="photos">
          {urls.map((url, i) => (
            <div key={i}>
              <Image
                unoptimized
                width={122}
                height={88}
                src={url}
                alt={cover ? "Capa" : "Prêmio " + (i + 1)}
              />
              <button
                aria-label="Remover imagem"
                onClick={() =>
                  cover
                    ? update("cover", "")
                    : update(
                        "images",
                        urls.filter((_, j) => j !== i),
                      )
                }
              >
                <X />
              </button>
            </div>
          ))}
        </div>
        <label className="upload">
          <ImagePlus />
          {cover ? "Imagem de capa" : "Imagens adicionais do prêmio (até 4)"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple={!cover}
            disabled={loading}
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (!files.length) return;
              if (!cover && files.length + urls.length > 4)
                return warn("São permitidas até quatro imagens adicionais.");
              load(true);
              try {
                const images = await Promise.all(files.map(convert));
                if (cover) update("cover", images[0]);
                else update("images", [...urls, ...images]);
              } catch (e) {
                warn(e instanceof Error ? e.message : "Imagem inválida.");
              } finally {
                load(false);
              }
            }}
          />
        </label>
      </div>
    );
  }
  function proceed(draft = false) {
    const message = validate(c, draft || step === 4 ? -1 : step, draft);
    if (message) return warn(message);
    if (draft || step === 4) {
      save(c, draft);
      return;
    }
    go(step + 1);
    warn("");
  }
  return (
    <div className="wizard">
      <div className="nbar">
        <button
          onClick={() => {
            if (confirm("Sair e descartar as alterações não salvas?")) back();
          }}
        >
          <ArrowLeft /> Voltar à lista
        </button>
        {(!item || item.state === "draft") && (
          <button disabled={busy || loading} onClick={() => proceed(true)}>
            <Save />
            Salvar rascunho
          </button>
        )}
      </div>
      <ol className="steps">
        {steps.map((s, i) => (
          <li
            key={s}
            className={i <= step ? "on" : ""}
            aria-current={i === step ? "step" : undefined}
          >
            <span>{i < step ? <Check size={16} /> : i + 1}</span>
            <em>{s}</em>
          </li>
        ))}
      </ol>
      <div className="nbox">
        <small>ETAPA {step + 1} DE 5</small>
        <h2>{steps[step]}</h2>
        <fieldset className="ngrid" disabled={busy || loading}>
          {step === 0 && (
            <>
              <div className="wide">{text("title", "Nome do sorteio", 80)}</div>
              <div className="wide">
                {text("description", "Descrição", 2000, true)}
              </div>
              {photos(true)}
            </>
          )}
          {step === 1 && (
            <>
              <div className="wide">{text("prize", "Nome do prêmio", 100)}</div>
              <div className="wide">
                {text("prizeDescription", "Descrição do prêmio", 2000, true)}
              </div>
              {photos(false)}
            </>
          )}
          {step === 2 && (
            <>
              {number("count", "Quantidade total de números")}
              {number("first", "Número inicial")}
              <label>
                Valor unitário por número
                <input
                  name="price"
                  inputMode="numeric"
                  value={money(c.price)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    if (Number(digits) <= 999999999)
                      update("price", Number(digits));
                  }}
                />
              </label>
              <label>
                Seleção dos números
                <select
                  name="selection"
                  value={c.selection}
                  onChange={(e) => update("selection", e.target.value)}
                >
                  {Object.entries(selections).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {number("min", "Mínimo por pedido")}
              {number("max", "Máximo por pedido")}
              {number("limit", "Limite por participante (opcional)")}
              <p>
                Faixa de números
                <br />
                {c.count > 0
                  ? formatNumber(c, c.first) +
                    " a " +
                    formatNumber(c, c.first + c.count - 1)
                  : "—"}
              </p>
              <div className="wide">
                <Projection c={c} />
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <p className="wide">Horário de Brasília (UTC−3)</p>
              {date("opens", "Abertura")}
              {date("closes", "Encerramento")}
              {date("scheduled", "Sorteio previsto")}
              {number("minutes", "Tempo de reserva em minutos")}
              <label className="wide">
                <input
                  type="checkbox"
                  style={{ width: 20 }}
                  checked={!!c.requireFull}
                  onChange={(e) => set({ ...c, requireFull: e.target.checked })}
                />
                Exigir venda de todos os números comercializáveis conforme o
                regulamento
              </label>
              {text("rules", "Regulamento", 5000, true)}
              {text("instructions", "Instruções adicionais", 2000, true)}
            </>
          )}
          {step === 4 && (
            <div className="wide">
              <Summary c={c} />
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="nbar">
          {step > 0 ? (
            <button
              disabled={busy || loading}
              onClick={() => {
                go(step - 1);
                warn("");
              }}
            >
              <ArrowLeft />
              Voltar
            </button>
          ) : (
            <span />
          )}
          <button
            className="purple"
            disabled={busy || loading}
            onClick={() => proceed()}
          >
            {loading
              ? "Processando…"
              : step === 4
                ? "Confirmar sorteio"
                : "Avançar"}
            <ArrowRight />
          </button>
        </div>
      </div>
    </div>
  );
}
