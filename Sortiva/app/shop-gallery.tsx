"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Gift,
  Share2,
  Copy,
  MessageCircle,
  X,
} from "lucide-react";
export function Gallery({
  images,
  title,
}: {
  images: string[];
  title: string;
}) {
  const [index, set] = useState(0),
    [bad, mark] = useState<string[]>([]);
  const x = useRef(0),
    y = useRef(0),
    dialog = useRef<HTMLDialogElement>(null);
  const list = images.filter((src) => !bad.includes(src));
  const current = index % Math.max(1, list.length);
  const shift = (delta: number) =>
    set((current + delta + list.length) % list.length);
  function viewer(large: boolean) {
    return (
      <div
        className="showcase"
        onTouchStart={(e) => {
          x.current = e.touches[0].clientX;
          y.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - x.current,
            dy = e.changedTouches[0].clientY - y.current;
          if (
            Math.abs(dx) > 45 &&
            Math.abs(dx) > Math.abs(dy) &&
            list.length > 1
          )
            shift(dx > 0 ? -1 : 1);
        }}
      >
        {list.length ? (
          <Image
            unoptimized
            priority={!large}
            width={900}
            height={675}
            src={list[current]}
            alt={title + " · foto " + (current + 1)}
            onError={() => mark((old) => [...old, list[current]])}
          />
        ) : (
          <div className="missing">
            <Gift size={60} />
            Imagem indisponível
          </div>
        )}
        {list.length > 1 && (
          <>
            <button aria-label="Foto anterior" onClick={() => shift(-1)}>
              <ChevronLeft />
            </button>
            <button aria-label="Próxima foto" onClick={() => shift(1)}>
              <ChevronRight />
            </button>
            <span aria-live="polite">
              {current + 1} / {list.length}
            </span>
          </>
        )}
        {large ? (
          <button
            aria-label="Fechar galeria"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        ) : (
          !!list.length && (
            <button
              aria-label="Ampliar imagem"
              onClick={() => dialog.current?.showModal()}
            >
              <Expand />
            </button>
          )
        )}
      </div>
    );
  }
  return (
    <div
      className="gallery"
      onKeyDown={(e) => {
        if (list.length > 1 && ["ArrowLeft", "ArrowRight"].includes(e.key))
          shift(e.key === "ArrowLeft" ? -1 : 1);
      }}
    >
      {viewer(false)}
      {list.length > 1 && (
        <div className="thumbs">
          {list.map((src, i) => (
            <button
              key={i}
              aria-label={"Ver foto " + (i + 1)}
              aria-pressed={i === current}
              onClick={() => set(i)}
            >
              <Image unoptimized src={src} width={80} height={60} alt="" />
            </button>
          ))}
        </div>
      )}
      <dialog ref={dialog} className="lightbox" aria-label="Galeria ampliada">
        {viewer(true)}
      </dialog>
    </div>
  );
}
export function Share({ title }: { title: string }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState(""),
    [copied, copy] = useState(false);
  return (
    <>
      <button
        onClick={() => {
          copy(false);
          setUrl(location.origin + location.pathname);
          modal.current?.showModal();
        }}
      >
        <Share2 />
        Compartilhar
      </button>
      <dialog
        ref={modal}
        className="shopDialog"
        aria-label="Compartilhar sorteio"
      >
        <button
          className="x"
          aria-label="Fechar"
          onClick={() => modal.current?.close()}
        >
          <X />
        </button>
        <h3>Compartilhar sorteio</h3>
        <input readOnly value={url} onFocus={(e) => e.target.select()} />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              copy(true);
            } catch {
              modal.current?.querySelector("input")?.select();
            }
          }}
        >
          <Copy />
          {copied ? "Link copiado" : "Copiar link"}
        </button>
        <a
          href={"https://wa.me/?text=" + encodeURIComponent(title + " " + url)}
          target="_blank"
          rel="noreferrer"
        >
          <MessageCircle />
          WhatsApp
        </a>
        {url && typeof navigator.share === "function" && (
          <button
            onClick={() => navigator.share({ title, url }).catch(() => {})}
          >
            <Share2 />
            Compartilhar no dispositivo
          </button>
        )}
      </dialog>
    </>
  );
}
