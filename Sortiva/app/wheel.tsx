import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { duration, pointed, brake, cruise, cutoff, revealLead } from "./spin";

const colors = [
  "#773de3",
  "#254c99",
  "#ad347f",
  "#453192",
  "#177584",
  "#9145bb",
];
export function paint(
  canvas: HTMLCanvasElement,
  names: string[],
  win = -1,
  numbered = false,
) {
  const ctx = canvas.getContext("2d")!;
  const step = (2 * Math.PI) / names.length;
  const scale = canvas.width / 800;
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  ctx.clearRect(-400, -400, 800, 800);
  names.forEach((name, i) => {
    ctx.save();
    ctx.rotate(i * step - Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 400, -step / 2, step / 2);
    ctx.closePath();
    ctx.fillStyle =
      i === win
        ? "#ffcf72"
        : colors[i === names.length - 1 && i % 6 === 0 ? 3 : i % 6];
    ctx.fill();
    ctx.strokeStyle = "#ffffff65";
    ctx.lineWidth = Math.min(1.6, 200 / names.length);
    ctx.stroke();
    ctx.clip();
    if (win >= 0 && i !== win) {
      ctx.fillStyle = "#0d042544";
      ctx.fillRect(-400, -400, 800, 800);
    }
    ctx.font = "bold " + Math.min(39, step * 175) + "px Arial";
    if (numbered) {
      const fontSize = Math.min(37, step * 174);
      ctx.font = "bold " + fontSize + "px Arial";
      const fit = Math.min(1, 266 / Math.max(1, ctx.measureText(name).width));
      ctx.font =
        "bold " + Math.max(18, Math.floor(fontSize * fit)) + "px Arial";
    }
    ctx.fillStyle = i === win ? "#311542" : "white";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const chars = Array.from(name);
    while (
      chars.length > 1 &&
      ctx.measureText(chars.join("") + "…").width > 270
    )
      chars.pop();
    ctx.fillText(
      chars.join("") + (chars.join("") === name ? "" : "…"),
      348,
      0,
      270,
    );
    ctx.restore();
  });
}

type Props = {
  entries: string;
  ends: number;
  reveal?: string | null;
  winner?: string | null;
  offset?: { current: number };
  title: string;
  prize: string;
  onNew?: () => void;
  onClose?: () => void;
};

export default memo(function Wheel({
  entries,
  ends,
  reveal,
  winner,
  offset,
  title,
  prize,
  onNew,
  onClose,
}: Props) {
  const names = useMemo<string[]>(() => JSON.parse(entries), [entries]);
  const disc = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const [done, finish] = useState(false);
  const [failed, report] = useState(false);
  const start = useRef<number | null>(null);
  const decision = useRef({ winner, reveal });
  useEffect(() => {
    decision.current = { winner, reveal };
  }, [winner, reveal]);
  useEffect(() => {
    if (names.length < 2) return;
    const wheel = disc.current!,
      name = label.current!,
      needle = pin.current!;
    start.current ??=
      performance.now() + ends - Date.now() - (offset?.current ?? 0) - duration;
    const origin = start.current;
    let frame = 0,
      last = -1,
      previous = 0,
      lastAngle = 0,
      braking: number | undefined;
    let impulse: Animation | undefined, fade: Animation | undefined;
    function animate(time: number) {
      try {
        const elapsed = Math.max(0, time - origin);
        const { winner, reveal } = decision.current;
        const result = winner ?? reveal;
        const target = result ? names.indexOf(result) : -1;
        if (elapsed >= cutoff && target >= 0 && braking === undefined) {
          // A returning tab can resume the shared trajectory. A visible tab
          // that actually coasted past the cutoff must brake from there.
          braking = previous > cutoff ? elapsed : cutoff;
        }
        const progress =
          braking === undefined
            ? 0
            : Math.min(1, (elapsed - braking) / revealLead);
        const angle =
          braking === undefined
            ? cruise(elapsed)
            : brake(cruise(braking), progress, names.length, target);
        wheel.style.transform = "rotate(" + angle + "turn)";
        const i = pointed(angle, names.length);
        if (i !== last) {
          name.textContent = names[i];
          name.style.setProperty(
            "--length",
            String(Math.max(12, Array.from(names[i]).length)),
          );
          if (last >= 0 && needle.animate) {
            const force = Math.min(
              8,
              1.5 +
                (Math.abs(angle - lastAngle) * 2800) /
                  Math.max(1, elapsed - previous),
            );
            impulse?.cancel();
            impulse = needle.animate(
              [
                { transform: "rotate(0deg)" },
                { transform: "rotate(" + force + "deg)", offset: 0.25 },
                { transform: "rotate(0deg)" },
              ],
              { duration: 95, easing: "ease-out" },
            );
            fade?.cancel();
            fade = name.animate([{ opacity: 0.84 }, { opacity: 1 }], 80);
          }
          last = i;
        }
        previous = elapsed;
        lastAngle = angle;
        if (progress === 1 && winner) {
          if (names[i] !== winner) throw Error();
          paint(wheel, names, i);
          finish(true);
          return;
        }
        frame = requestAnimationFrame(animate);
      } catch {
        report(true);
      }
    }
    try {
      paint(wheel, names);
      frame = requestAnimationFrame(animate);
    } catch {
      report(true);
    }
    return () => {
      cancelAnimationFrame(frame);
      impulse?.cancel();
      fade?.cancel();
    };
  }, [ends, names, offset]);
  if (failed)
    return (
      <section className="stage" role="status">
        {winner
          ? "Vencedor do sorteio · " + winner
          : "Roleta indisponível. Aguardando o resultado registrado…"}
        {winner && onClose && <button onClick={onClose}>Fechar</button>}
      </section>
    );
  if (names.length < 2)
    return <p>São necessários pelo menos dois participantes.</p>;
  return (
    <section className="stage">
      <div className="event">
        {title} · {prize}
      </div>
      <div className="caption" role="status">
        {done
          ? "Vencedor do sorteio"
          : "Em jogo · " + names.length + " participantes"}
      </div>
      <div className="candidate" ref={label} />
      <div className="rim">
        <canvas
          width="1600"
          height="1600"
          ref={disc}
          aria-label="Roleta de participantes"
        />
        <span className="hub">
          <Trophy />
        </span>
        <div className="needle" ref={pin} />
        {done &&
          Array.from({ length: 32 }, (_, i) => (
            <i
              key={i}
              style={{
                left: (i % 2 ? 76 : -4) + ((i * 37) % 28) + "%",
                background: ["#ffda89", "#c293ff", "#66efef"][i % 3],
                animationDelay: (i % 7) * 0.08 + "s",
              }}
            />
          ))}
      </div>
      {done && (
        <div className="again">
          {onClose && <button onClick={onClose}>Fechar</button>}
          {onNew && (
            <button className="purple" onClick={onNew}>
              {onClose ? "Novo sorteio" : "Reiniciar demonstração"}
            </button>
          )}
        </div>
      )}
    </section>
  );
});
