import { useEffect, useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { paint } from "../wheel";
import { cruise, brake, pointed, cutoff, duration, revealLead } from "../spin";
import type { Prep, Pulse } from "./page";
export default function Disc({
  prep,
  run,
  replay,
  offset,
  tone,
  complete,
}: {
  prep: Prep;
  run?: Pulse;
  replay: number;
  offset: { current: number };
  tone: (n: number, l?: number) => void;
  complete: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    label = useRef<HTMLDivElement>(null),
    num = useRef<HTMLDivElement>(null),
    needle = useRef<HTMLDivElement>(null),
    count = useRef<HTMLDivElement>(null),
    decision = useRef(run);
  const [won, celebrate] = useState(false),
    [failed, fail] = useState(false);
  const ends = replay || run?.ends || 0,
    adaptive = prep.stats.total > prep.slots.length;
  useEffect(() => {
    decision.current = run;
  }, [run]);
  useEffect(() => {
    const wheel = canvas.current!,
      pin = needle.current!,
      slots = prep.slots.map((x) => ({ ...x })),
      n = slots.length;
    const fit = () =>
      Math.min(
        1600,
        Math.max(
          640,
          Math.ceil(wheel.clientWidth * Math.max(1.25, devicePixelRatio)),
        ),
      );
    wheel.width = wheel.height = fit();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pad = (x: number) =>
      String(x).padStart(
        String(prep.meta.first + prep.meta.count - 1).length,
        "0",
      );
    const formatted = slots.map(x=>"Nº "+pad(x.number));
    const repaint = (win = -1) =>
      paint(
        wheel,
        slots.map((x) => pad(x.number) + (n <= 20 ? " " + x.label : "")),
        win,
        true,
      );
    let frame = 0,
      last = -1,
      previous = 0,
      angle = 0,
      braking = -1,
      target = -1,
      beat = -1,
      lastSound = -100,
      lastPaint = -1,
      impulse: Animation | undefined,
      timer: ReturnType<typeof setTimeout>;
    const origin =
      performance.now() +
      ends -
      Date.now() -
      (replay ? 0 : offset.current) -
      duration;
    function step(t: number) {
      try {
        const elapsed = ends ? t - origin : -4000,
          ms = Math.max(0, elapsed),
          d = decision.current;
        const current =
          elapsed < -3000
            ? 3
            : elapsed < 0
              ? Math.ceil(-elapsed / 1000)
              : elapsed < 500
                ? 0
                : -1;
        if (ends && current !== beat) {
          beat = current;
          count.current!.textContent =
            current < 0 ? "" : current === 0 ? "SORTEANDO!" : String(current);
          if (current >= 0) {
            tone(current === 0 ? 880 : 440, 0.16);
            count.current!.animate?.(
              [
                { opacity: 0, transform: "scale(.7)" },
                { opacity: 1, transform: "scale(1)" },
              ],
              180,
            );
          }
        }
        if (ms >= cutoff && d?.target && braking < 0) {
          braking = previous > cutoff ? ms : cutoff;
          target = adaptive
            ? Math.ceil(((d.target.idx + 1) * n) / prep.stats.total) - 1
            : d.target.idx;
          if (adaptive) {
            slots[target] = d.target;
            formatted[target]="Nº "+pad(d.target.number);
            repaint();
            last = -1;
          }
        }
        const progress =
          braking < 0 ? 0 : Math.min(1, (ms - braking) / revealLead);
        const next =
          braking < 0
            ? cruise(ms)
            : brake(cruise(braking), progress, n, target);
        const i = pointed(next, n);
        if(next!==angle)wheel.style.transform = "translateZ(0) rotate(" + next + "turn)";
        if (i !== last) {
          const entry = slots[i];
          if(label.current!.textContent!==entry.label)label.current!.textContent = entry.label;
          num.current!.textContent = formatted[i];
          if (last >= 0 && ms-lastSound>45) {
            const force = Math.min(
              9,
              1.5 +
                (Math.abs(next - angle) * 2800) / Math.max(1, ms - previous),
            );
            impulse?.cancel();
            impulse = reduced
              ? undefined
              : pin.animate?.(
                  [
                    { transform: "rotate(0deg)" },
                    { transform: "rotate(" + force + "deg)", offset: 0.25 },
                    { transform: "rotate(0deg)" },
                  ],
                  { duration: 95, easing: "ease-out" },
                );
            if (ms - lastSound > 45) {
              tone(970, 0.028);
              lastSound = ms;
            }
          }
          last = i;
        }
        previous = ms;
        angle = next;
        if (progress === 1 && d?.revealed) {
          if (i !== target || slots[i].number !== d.target?.number)
            throw Error();
          if (lastPaint !== i) {
            repaint(i);
            lastPaint = i;
            celebrate(true);
            timer = setTimeout(complete, 1500);
          }
          return;
        }
        if (ends) frame = requestAnimationFrame(step);
      } catch {
        queueMicrotask(() => fail(true));
      }
    }
    try {
      repaint();
      step(performance.now());
    } catch {
      queueMicrotask(() => fail(true));
    }
    return () => {
      cancelAnimationFrame(frame);
      impulse?.cancel();
      clearTimeout(timer);
    };
  }, [prep, ends, replay, offset, tone, complete, adaptive]);
  useEffect(() => {
    if (failed && run?.revealed) {
      const timer = setTimeout(complete, 100);
      return () => clearTimeout(timer);
    }
  }, [failed, run?.revealed, complete]);
  return (
    <div className={"stage stage8 " + (won ? "stopped8" : "")}>
      <div className="candidate8" ref={label} />
      <div className="number8" ref={num} />
      <div className="rim">
        <canvas
          ref={canvas}
          width={1600}
          height={1600}
          aria-label="Roleta de números"
        />
        <span className="hub">
          <Trophy />
        </span>
        <div className="needle" ref={needle} />
        {won &&
          Array.from({ length: 62 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 53) % 100) + "%",
                background: ["#ffda89", "#bd98ff", "#66efef"][i % 3],
                animationDelay: 0.1 + (i % 8) * 0.06 + "s",
              }}
            />
          ))}
      </div>
      <p>
        {prep.stats.total.toLocaleString("pt-BR")} participações{" "}
        {adaptive
          ? "· Visualização simplificada em 24 faixas, com um exemplo por faixa."
          : "· Uma fatia por número"}
      </p>
      <div className="count8" ref={count} />
      {failed && (
        <p>Apresentação indisponível. Aguardando o registro oficial.</p>
      )}
    </div>
  );
}
