import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
export function runMaintenance(port, isolatedSecret) {
  const secret =
    isolatedSecret ??
    (existsSync(".dev.vars") &&
      readFileSync(".dev.vars", "utf8").match(
        /^CHECKOUT_SECRET=([a-f0-9]{64})/m,
      )?.[1]);
  if (!secret) return;
  const key = createHash("sha256")
    .update("maintenance:" + secret)
    .digest("hex");
  const handle = setInterval(async () => {
    try {
      const res = await fetch("http://127.0.0.1:" + port + "/api/pedidos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Sortiva": "checkout",
          "X-Maintenance": key,
        },
        body: JSON.stringify({ op: "maintenance" }),
        signal: AbortSignal.timeout(7000),
        redirect: "error",
      });
      if (!res.ok) console.warn("Falha na manutenção de reservas", res.status);
    } catch {
      console.warn("Aguardando servidor de reservas.");
    }
  }, 15000);
  handle.unref();
  return handle;
}
