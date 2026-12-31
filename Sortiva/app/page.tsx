"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Tickets,
  LockKeyhole,
  Radio,
  Trophy,
  Users,
  Gift,
  Plus,
  LogOut,
  X,
  Play,
  CalendarDays,
  Ticket,
  Share2,
  Trash2,
} from "lucide-react";
import AdminShell from "./admin-shell";
import Numbered from "./numbered-panel";
import Art from "./art";
import Wheel from "./wheel";
import { IntegrityError, verify, type Draw } from "./audit";
import { duration, revealLead } from "./spin";
const sample = [
  "Ana Lima",
  "Bruno Reis",
  "Carla Dias",
  "Diego Luz",
  "Eva Alves",
  "Felipe Sá",
  "Gabi Melo",
  "Hugo Costa",
  "Iara Cruz",
  "João Silva",
];
export default function Home() {
  const [enabled, enable] = useState(false),
    [panel, manage] = useState("");
  const [rows, set] = useState<Draw[]>([]),
    [key, auth] = useState(""),
    [modal, show] = useState(""),
    [error, err] = useState(""),
    [history, tab] = useState(false),
    [now, tick] = useState(0),
    [live, present] = useState<Draw | null>(null),
    [demo, simulate] = useState(0),
    [busy, wait] = useState(false),
    [offline, fail] = useState(false),
    [invalid, reject] = useState(false),
    [loaded, ready] = useState(false),
    [selected, pick] = useState(""),
    [names, list] = useState<string[]>([]),
    [copied, copy] = useState(false);
  const offset = useRef(0),
    pinned = useRef<Draw | undefined>(undefined),
    receipt = useRef<{ id: string; commitment: string } | null>(null),
    request = useRef<AbortController | null>(null),
    submitting = useRef(false),
    dialog = useRef<HTMLDialogElement>(null);
  const login = "Área do administrador",
    create = "Novo sorteio",
    test = "Demonstração";
  function open(m: string, id = "") {
    err("");
    pick(id);
    show(m);
    dialog.current?.showModal();
  }
  const close = useCallback(() => {
    dialog.current?.close();
    show("");
    list([]);
  }, []);
  const refresh = useCallback(
    async (force = false) => {
      if (request.current && !force) return;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      const timeout = setTimeout(() => controller.abort(), 5500);
      const sent = Date.now();
      try {
        const res = await fetch("/api", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data = (await res.json()) as { now: number; results: Draw[] };
        const current = data.results.find((d) => d.ends && !d.winner);
        const previous = pinned.current;
        const started = receipt.current;
        if (
          started &&
          data.results.find((d) => d.id === started.id)?.commitment !==
            started.commitment
        )
          throw new IntegrityError();
        if (previous && !data.results.some((d) => d.id === previous.id))
          throw new IntegrityError();
        await Promise.all(
          data.results
            .filter((d) => d.ends)
            .map((d) =>
              verify(d, previous?.id === d.id ? previous : undefined),
            ),
        );
        if (request.current !== controller || controller.signal.aborted) return;
        receipt.current = null;
        offset.current = data.now - (sent + Date.now()) / 2;
        const result = data.results.find((d) => d.id === previous?.id);
        if (current) {
          pinned.current = current;
          if (dialog.current?.open) close();
        } else if (result?.winner) pinned.current = undefined;
        present((old) => {
          if (current?.entries && current.entries !== "[]") return current;
          if (old && !old.winner && result?.winner && old.id === result.id)
            return { ...old, winner: result.winner };
          return old;
        });
        set(data.results);
        tick(data.now);
        ready(true);
        fail(false);
        reject(false);
      } catch (e) {
        if (request.current === controller) {
          if (e instanceof IntegrityError) reject(true);
          else fail(true);
        }
      } finally {
        clearTimeout(timeout);
        if (request.current === controller) request.current = null;
      }
    },
    [close],
  );
  useEffect(() => {
    if (location.pathname.replace(/\/$/, "") !== "/admin") return;
    fetch("/api", {
      method: "POST",
      headers: { "X-Admin-Key": "Bearer session" },
      body: JSON.stringify({ action: "resume" }),
    })
      .then((r) => r.json() as Promise<{ signed: boolean; numbered: boolean }>)
      .then((d) => {
        if (d.signed) {
          auth("session");
          enable(d.numbered);
        } else open(login);
      })
      .catch(() => open(login));
  }, []);
  useEffect(() => {
    if (!key || !enabled) return;
    const id = new URLSearchParams(location.search).get("apuracao");
    if (id && /^[a-z0-9-]{1,100}$/i.test(id))
      location.replace("/apuracao?id=" + id);
  }, [key, enabled]);
  const active = rows.filter((r) => r.ends && !r.winner),
    pending = rows.filter((r) => !r.ends),
    past = rows.filter((r) => r.winner).sort((a, b) => b.ends - a.ends);
  const recorded = past.find((d) => d.id === selected);
  const end = active[0]?.ends,
    revealed = !!active[0]?.reveal;
  useEffect(() => {
    const resume = () => {
      if (!document.hidden) void refresh(true);
    };
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(
      () => {
        if (!document.hidden) void refresh();
      },
      end ? 900 : 3000,
    );
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [end, refresh]);
  useEffect(() => {
    if (!end) return;
    const delay =
      end - (revealed ? 0 : revealLead) - Date.now() - offset.current;
    const timer = setTimeout(
      () => void refresh(true),
      Math.max(50, delay + 25),
    );
    return () => clearTimeout(timer);
  }, [end, revealed, refresh]);
  async function post(action: string, fields: Record<string, string> = {}) {
    if (submitting.current) return;
    submitting.current = true;
    wait(true);
    err("");
    try {
      const res = await fetch("/api", {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Key": "Bearer " + (fields.password || key),
        },
        body: JSON.stringify({
          action,
          id: selected,
          ...fields,
          password: undefined,
        }),
      });
      const data = (await res.json()) as {
        numbered: boolean;
        until: number;
        names: string[];
        error: string;
        id: string;
        commitment: string;
      };
      if (!res.ok) {
        err(data.error);
        if (res.status === 409) await refresh(true);
        return;
      }
      if (action === "start")
        receipt.current = { id: data.id, commitment: data.commitment };
      if (action === "login") {
        auth("session");
        enable(data.numbered);
      }
      if (action === "replay") simulate(data.until);
      if (action === "view" || action === "replay") {
        list(data.names);
        return;
      }
      close();
      tab(false);
      await refresh(true);
    } catch {
      err("Falha na conexão. Verificando o estado do sorteio.");
      await refresh(true);
    } finally {
      submitting.current = false;
      wait(false);
    }
  }
  function card(d: Draw) {
    return (
      <article key={d.id}>
        <span className="symbol">
          <Gift />
        </span>
        <section>
          <h3>{d.title}</h3>
          <p>{d.prize}</p>
          <small>
            <Users size={16} />
            {d.total} participantes{" "}
            {d.winner && " · " + new Date(d.ends).toLocaleString("pt-BR")}
          </small>
        </section>
        {d.winner ? (
          <>
            <strong>
              <Trophy />
              {d.winner}
            </strong>
            {key && !active.length && (
              <button
                disabled={busy}
                onClick={() => {
                  open("Reprodução", d.id);
                  void post("replay", { id: d.id });
                }}
              >
                Reproduzir
              </button>
            )}
          </>
        ) : d.ends ? (
          <strong>
            {Math.max(0, Math.ceil((d.ends - now) / 1000)) || "Apurando…"}
          </strong>
        ) : key && !active.length && !invalid ? (
          <aside>
            <button
              onClick={() => {
                open("Participantes", d.id);
                post("view", { id: d.id });
              }}
            >
              <Users />
              Lista
            </button>
            <button
              aria-label="Excluir"
              onClick={() => open("Excluir sorteio", d.id)}
            >
              <Trash2 />
            </button>
            <button
              className="purple"
              disabled={busy || !!active.length}
              onClick={() => open("Iniciar sorteio", d.id)}
            >
              Iniciar
            </button>
          </aside>
        ) : (
          <small>Aguardando início</small>
        )}
      </article>
    );
  }
  return (
    <>
      {(!key || !enabled || active.length > 0 || live || invalid) && (
        <header>
          <div className="wrap">
            <b>
              <Tickets />
              Sortiva
            </b>
            <nav>
              {!key && (
                <a className="buyerLink" href="/meus-numeros">
                  Meus números
                </a>
              )}
              {["Sorteios", "Resultados"].map((label, i) => (
                <button
                  key={i}
                  className={history === !!i ? "current" : ""}
                  onClick={() => {
                    manage("");
                    tab(!!i);
                  }}
                >
                  {i ? <Trophy /> : <Radio />}
                  {label}
                </button>
              ))}
            </nav>
            {key ? (
              <button
                onClick={async () => {
                  manage("");
                  await fetch("/api", {
                    method: "POST",
                    headers: { "X-Admin-Key": "Bearer session" },
                    body: JSON.stringify({ action: "logout" }),
                  });
                  enable(false);
                  auth("");
                  close();
                }}
              >
                <LogOut />
                Sair
              </button>
            ) : (
              <button onClick={() => open(login)}>
                <LockKeyhole />
                Área do admin
              </button>
            )}
          </div>
        </header>
      )}
      <AdminShell
        signed={!!key && enabled && !active.length && !live && !invalid}
        manage={manage}
        exit={() => {
          auth("");
          enable(false);
          manage("");
        }}
      >
        <main className="wrap">
          {panel && enabled && key && !active.length && !invalid ? (
            <Numbered initial={panel} secret={key} exit={() => manage("")} />
          ) : (
            <>
              {!history && !live && !active.length && !invalid && (
                <div className="hero">
                  <Art />
                  <div className="copy">
                    <label>
                      <Radio /> TRANSMISSÃO AO VIVO
                    </label>
                    <h1>Sorteios ao vivo</h1>
                    <p>
                      Acompanhe a roleta e descubra quem ganhou em tempo real.
                    </p>
                    {key ? (
                      <div className="createActions">
                        <button onClick={() => open(create)}>
                          <Plus />
                          Criar sorteio
                        </button>
                        {enabled && (
                          <button onClick={() => manage("list")}>
                            <Ticket />
                            Numerados
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          simulate(Date.now() + duration);
                          open(test);
                        }}
                      >
                        <Play fill="currentColor" />
                        Ver demonstração
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!history && live && !invalid && (
                <Wheel
                  key={live.id}
                  entries={live.entries!}
                  ends={live.ends}
                  offset={offset}
                  reveal={live.reveal}
                  winner={live.winner}
                  title={live.title}
                  prize={live.prize}
                  onClose={() => present(null)}
                  onNew={
                    key
                      ? () => {
                          present(null);
                          open(create);
                        }
                      : undefined
                  }
                />
              )}
              {invalid && (
                <p role="alert">
                  Falha ao verificar o sorteio. Exibição suspensa até nova
                  verificação.
                </p>
              )}
              {offline && (
                <p role="alert">Conexão interrompida. Tentando atualizar…</p>
              )}
              {history ? (
                <>
                  <h2>
                    <Trophy />
                    Resultados
                  </h2>
                  {past.map(card)}
                  {!past.length && (
                    <div className="empty">
                      <Trophy />
                      <h3>Nenhum resultado ainda</h3>Os ganhadores aparecerão
                      aqui automaticamente.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div aria-live="polite">
                    {!!active.length && !live && (
                      <>
                        <h2>
                          <Radio />
                          Ao vivo agora
                        </h2>
                        {active.map(card)}
                      </>
                    )}
                    {past.length > 0 && !live && (
                      <>
                        <h2>
                          <Trophy />
                          Último resultado
                        </h2>
                        {card(past[0])}
                      </>
                    )}
                  </div>
                  <div className="row">
                    <h2>
                      <CalendarDays />
                      Próximos sorteios
                    </h2>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(location.origin);
                          copy(true);
                          setTimeout(() => copy(false), 2500);
                        } catch {
                          open("Compartilhar");
                        }
                      }}
                    >
                      <Share2 />
                      {copied ? "Link copiado" : "Compartilhar"}
                    </button>
                  </div>
                  {pending.map(card)}
                  {!pending.length && !live && (
                    <div className="empty">
                      <Ticket />
                      <h3>
                        {loaded
                          ? "Nenhum sorteio agendado"
                          : "Consultando sorteios…"}
                      </h3>
                      {loaded &&
                        (key
                          ? "Clique em Criar sorteio para publicar o primeiro."
                          : "Novos sorteios aparecerão aqui automaticamente.")}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </main>
      </AdminShell>
      <dialog
        className={modal === test || modal === "Reprodução" ? "preview" : ""}
        ref={dialog}
        onCancel={close}
      >
        <button className="x" aria-label="Fechar" onClick={close}>
          <X />
        </button>
        <h3>{modal}</h3>
        {enabled && modal === create && (
          <div className="modes">
            <span>Participantes</span>
            <button
              onClick={() => {
                close();
                tab(false);
                manage("new");
              }}
            >
              Por números
            </button>
          </div>
        )}
        {modal === "Reprodução" ? (
          recorded && names.length ? (
            <Wheel
              entries={JSON.stringify(names)}
              ends={demo}
              title={recorded.title}
              prize={recorded.prize}
              winner={recorded.winner}
              onClose={close}
            />
          ) : (
            <p role="status">{error || "Carregando reprodução…"}</p>
          )
        ) : modal === test ? (
          <Wheel
            key={demo}
            entries={JSON.stringify(sample)}
            ends={demo}
            winner={sample[0]}
            title="Sorteio fictício"
            prize="Vale-presente"
            onNew={() => simulate(Date.now() + duration)}
          />
        ) : modal === "Compartilhar" ? (
          <input
            readOnly
            value={location.origin}
            onFocus={(e) => e.target.select()}
          />
        ) : modal === "Participantes" ? (
          names.map((n) => <p key={n}>{n}</p>)
        ) : (
          modal && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                post(
                  modal === login
                    ? "login"
                    : modal === create
                      ? "create"
                      : modal === "Excluir sorteio"
                        ? "remove"
                        : "start",
                  Object.fromEntries(new FormData(e.currentTarget)) as Record<
                    string,
                    string
                  >,
                );
              }}
            >
              {modal === login ? (
                <label>
                  Senha de administrador
                  <input
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                  />
                </label>
              ) : modal === create ? (
                <>
                  <label>
                    Nome do sorteio
                    <input required name="title" maxLength={80} />
                  </label>
                  <label>
                    Prêmio
                    <input required name="prize" maxLength={100} />
                  </label>
                  <label>
                    Participantes, um por linha
                    <textarea required name="names" rows={6} />
                  </label>
                  <p>
                    Use de 2 a 1.000 nomes distintos. Todos verão os nomes
                    durante o giro. O nome do ganhador ficará público no
                    histórico.
                  </p>
                </>
              ) : (
                <p>
                  {rows.find((d) => d.id === selected)?.title} —{" "}
                  {modal === "Excluir sorteio"
                    ? "A exclusão é definitiva."
                    : "Todos verão os nomes na roleta durante o giro. Não será possível refazer o sorteio."}
                </p>
              )}
              <button disabled={busy} className="purple">
                {modal === login
                  ? "Entrar"
                  : modal === create
                    ? "Publicar sorteio"
                    : modal}
              </button>
            </form>
          )
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
