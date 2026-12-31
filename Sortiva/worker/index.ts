import { provider, type Settings } from "../app/payment-provider";
import { reconcile } from "../app/finance";
import { sweep } from "../app/orders";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async scheduled(_event: ScheduledController, env: Cloudflare.Env) {
    if ((env as { SORTIVA_STAGE?: string }).SORTIVA_STAGE === "homologacao") {
      await reconcile(env.DB!, provider(env.DB!, env as Settings));
      await sweep(env.DB!, true);
      await env
        .DB!.prepare("insert into admin_log values(?,'maintenance')")
        .bind(Date.now())
        .run();
    }
  },
  async fetch(
    request: Request,
    env: Cloudflare.Env,
    ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>,
  ) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt)
            return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return {
              status: "request_context_expired",
              message: "This request has expired. Please try again.",
            };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const path = new URL(request.url).pathname;
    const run = () =>
      runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    if (path !== "/api" && !path.startsWith("/api/")) return run();
    const trace = crypto.randomUUID(),
      start = Date.now();
    const op = [
      "/api",
      "/api/pedidos",
      "/api/asaas",
      "/api/pedidos/area",
    ].includes(path)
      ? path
      : "/api/publico";
    let response: Response;
    try {
      response = await run();
    } catch {
      response = new Response(null, { status: 500 });
    }
    const status = response.status;
    const headers = new Headers(response.headers);
    headers.set("X-Request-Id", trace);
    headers.set("Server-Timing", "worker;dur=" + (Date.now() - start));
    if (status >= 500 || Date.now() - start > 2000)
      console.warn(
        JSON.stringify({
          trace,
          op,
          method: request.method,
          status,
          at: new Date(start).toISOString(),
          ms: Date.now() - start,
        }),
      );
    if (status >= 500) {
      headers.delete("content-length");
      headers.delete("content-encoding");
      headers.set("cache-control", "private, no-store");
      headers.set("content-type", "application/json");
      return new Response(
        JSON.stringify({
          error:
            "Serviço temporariamente indisponível. Confira o registro antes de tentar novamente.",
          trace,
        }),
        { status, headers },
      );
    }
    return new Response(response.body, { status, headers });
  },
};

export default worker;
