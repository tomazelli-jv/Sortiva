export const duration = 15000;
export const revealLead = 1800;
export const cutoff = duration - revealLead;
const speed = 1.25;

export function validEntries(names: string[]) {
  return (
    names.length >= 2 &&
    names.length <= 1000 &&
    names.every((name) => name.length > 0 && name.length <= 60) &&
    new Set(names.map((name) => name.toLowerCase())).size === names.length
  );
}

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export function seal(
  id: string,
  ends: number,
  hash: string,
  winner: string,
  nonce: string,
) {
  return digest(JSON.stringify(["sortiva-v1", id, ends, hash, winner, nonce]));
}

// Integral of a smoothstep speed ramp. No input depends on the draw.
export function cruise(ms: number) {
  const s = Math.max(0, ms) / 1000;
  const peak = 2.4;
  if (s < 1) return peak * s ** 3 * (1 - s / 2);
  if (s < 5) return peak * (s - 0.5);
  const span = cutoff / 1000 - 5;
  const u = Math.min(1, (s - 5) / span);
  return (
    peak * (s - 0.5) +
    (speed - peak) *
      (span * u ** 3 * (1 - u / 2) + Math.max(0, s - cutoff / 1000))
  );
}

// For a late response keep coasting, then match the actual position and speed.
export function brake(
  origin: number,
  progress: number,
  count: number,
  target: number,
) {
  const end = Math.ceil(origin + target / count + 0.42) - target / count;
  const distance = end - origin;
  const power = (speed * revealLead) / 1000 / distance;
  return end - distance * Math.max(0, 1 - progress) ** power;
}

export function turns(t: number, count: number, target: number) {
  const ms = t * duration;
  return ms <= cutoff
    ? cruise(ms)
    : brake(cruise(cutoff), (ms - cutoff) / revealLead, count, target);
}

export function pointed(angle: number, count: number) {
  return ((-Math.floor(angle * count + 0.5) % count) + count) % count;
}
