import { appendFileSync } from "node:fs";
const attempts = new Map();
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const phase = globalThis.qaPhase;
  if (!process.env.QA_TRACE || !String(input).startsWith("http://127.0.0.1:"))
    return original(input, init);
  const at = Date.now(),
    url = new URL(input),
    op = url.pathname.startsWith("/api/publico/") ? "publico" : url.pathname;
  let action = "";
  try {
    const b = JSON.parse(init?.body || "{}");
    action = b.op || b.action || "";
  } catch {}
  const key = phase + ":" + op + ":" + (init?.body || "");
  const attempt = (attempts.get(key) || 0) + 1;
  let res;
  try {
    return (res = await original(input, init));
  } finally {
    if (!res || res.status >= 500) attempts.set(key, attempt);
    else attempts.delete(key);
    appendFileSync(
      process.env.QA_TRACE,
      JSON.stringify({
        instance: globalThis.qaInstance,
        method: init?.method || "GET",
        operation: /^[a-zA-Z]{1,24}$/.test(action) ? action : "other",
        phase,
        at,
        op,
        attempt,
        recovery: attempt > 1 ? res?.ok : null,
        ms: Date.now() - at,
        trace: res?.headers.get("x-request-id"),
        status: res?.status || 0,
      }) + "\n",
    );
  }
};
