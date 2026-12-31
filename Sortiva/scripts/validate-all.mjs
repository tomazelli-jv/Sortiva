import { spawn, spawnSync } from "node:child_process";
import {
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
  statSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { createServer } from "node:net";
const start = Date.now(),
  dir = "outputs/qa9-" + start;
mkdirSync(dir, { recursive: true });
const env = {
  ...process.env,
  SORTIVA_QA_DIR: dir.slice(8),
  SORTIVA_QA_PORT: "5294",
  QA_TRACE: dir + "/events.jsonl",
};
function version() {
  const hash = createHash("sha256");
  for (const entry of [
    "app",
    "components",
    "db",
    "public",
    "worker",
    "hooks",
    "scripts",
    "drizzle",
    "lib",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "wrangler.local.json",
    "vite.config.ts",
    "next.config.ts",
    "eslint.config.mjs",
    "outputs/qa/package-lock.json",
  ]) {
    for (const file of statSync(entry).isDirectory()
      ? readdirSync(entry, { recursive: true })
          .sort()
          .map((f) => entry + "/" + f)
      : [entry])
      if (statSync(file).isFile()) hash.update(file).update(readFileSync(file));
  }
  return hash.digest("hex");
}
const revision = version(),
  suites = [];
console.log(dir, revision);
function finish() {
  const totals = {
    revision,
    start,
    duration: Date.now() - start,
    passed: suites.reduce((s, x) => s + x.passed, 0),
    failed: suites.filter((x) => !x.ok).length,
    skipped: suites.reduce((s, x) => s + x.skipped, 0),
    suites,
  };
  writeFileSync(dir + "/summary.json", JSON.stringify(totals, null, 2));
  return totals;
}
async function run(name, command, count = 0) {
  let out = "",
    t = Date.now();
  const args = command.startsWith("npm ")
    ? [process.env.npm_execpath, "run", command.slice(4)]
    : [
        "--import",
        "tsx",
        "--import",
        "./scripts/trace9.mjs",
        ...command.split(" "),
      ];
  const proc = spawn(process.execPath, args, {
    env: { ...env, QA_TRACE: dir + "/" + name + ".jsonl" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const s of [proc.stdout, proc.stderr])
    s.on("data", (b) => {
      out += b;
    });
  const code = await new Promise((r) => proc.once("close", r));
  writeFileSync(dir + "/" + name + ".log", out);
  let passed = (out.match(/^(PASS\b|ok \d+ )/gm) || []).length;
  if (name === "unit") passed = Number(out.match(/pass (\d+)/)?.[1] || 0);
  if (name === "public") passed = Number(out.match(/PASS (\d+)/)?.[1] || 0);
  if (name === "adminBench") passed = code === 0 ? 1 : 0;
  const skipped = Number(out.match(/skipped (\d+)/)?.[1] || 0);
  const ok = code === 0 && passed >= count && !skipped;
  suites.push({ name, passed, skipped, ok, ms: Date.now() - t });
  console.log(name, ok ? "OK" : "FAIL", passed, Date.now() - t);
  finish();
  if (!ok) process.exitCode = 1;
  return ok;
}
for (const step of ["typecheck", "lint", "build"])
  if (!(await run(step, "npm " + step))) throw Error(step);
await run(
  "unit",
  "--test app/numbered.test.mjs app/public.test.mjs app/spin.test.mjs scripts/asaas-contract.test.mjs",
  41,
);
await run("auth", "scripts/auth9.mjs", 3);
await run("calendar", "scripts/calendar9.mjs", 5);
const endurance = Promise.all(
  [1, 2, 3].map((i) =>
    run("soak" + i, "scripts/audit-orders.mjs --pix --long " + i, 1),
  ),
);
const socket = createServer();
await new Promise((r, j) =>
  socket.once("error", j).listen(5294, "127.0.0.1", r),
);
await new Promise((r) => socket.close(r));
if (!(await run("init", "scripts/demo-public.mjs --init"))) throw Error("init");
const demo = spawn(process.execPath, ["scripts/demo-public.mjs"], {
  env,
  stdio: ["ignore", "pipe", "pipe"],
  detached: process.platform !== "win32",
});
demo.stdout.resume();
demo.stderr.resume();
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try {
      if (
        (await fetch("http://127.0.0.1:5294/api/publico/fone-aura-prata")).ok
      ) {
        ready = true;
        break;
      }
    } catch {}
  }
  if (!ready) throw Error("servidor isolado");

  for (const [name, file, n] of [
    ["visual", "visual9", 3],
    ["public", "audit-public", 14],
    ["touch", "audit-touch", 3],
    ["availability", "audit-availability", 2],
    ["prepare", "preparar-comprador", 0],
    ["smoke", "smoke9", 1],
  ])
    await run(name, "scripts/" + file + ".mjs", n);
} finally {
  if (demo.exitCode === null) {
    if (process.platform === "win32")
      spawnSync("taskkill", ["/PID", String(demo.pid), "/T", "/F"]);
    else process.kill(-demo.pid, "SIGTERM");
  }
}
await run("wheel", "scripts/audit-wheel.mjs", 19);
await run("numbered", "scripts/audit-wheel.mjs --numbered", 11);
for (const [name, params, n] of [
  ["orders", "", 18],
  ["checkout", " --ui", 9],
  ["pix", " --pix", 20],
  ["pixui", " --pix --ui", 10],
  ["buyer", " --pix --buyer", 29],
  ["buyerui", " --pix --buyer --visual", 19],
  ["admin", " --pix --admin", 32],
  ["journey", " --pix --journey", 6],
  ["draw", " --pix --draw", 31],
  ["scale", " --pix --scale", 4],
])
  await run(name, "scripts/audit-orders.mjs" + params, n);
await run("adminBench", "scripts/admin-bench.mjs", 1);
await run("drawBench", "scripts/draw-bench.mjs", 19);
await endurance;
for (const i of [1, 2, 3])
  await run("stable" + i, "scripts/audit-orders.mjs --pix --stable " + i, 8);
await run("history", "scripts/audit-orders.mjs --pix --history", 7);
for (const file of readdirSync(dir).filter(
  (f) => f.endsWith(".jsonl") && f !== "events.jsonl",
))
  writeFileSync(env.QA_TRACE, readFileSync(dir + "/" + file), { flag: "a" });
await run("gallery", "scripts/draw-gallery.mjs");
if (existsSync(env.QA_TRACE)) {
  const events = readFileSync(env.QA_TRACE, "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  const stats = {};
  for (const phase of "ABCDEFGHIJ") {
    const rows = events.filter((x) => x.phase === phase),
      ms = rows.map((x) => x.ms).sort((x, y) => x - y),
      n = rows.length;
    const success = rows.filter(
        (x) => x.status >= 200 && x.status < 300,
      ).length,
      conflicts = rows.filter((x) => x.status === 409 && phase === "C").length;
    stats[phase] = {
      n,
      repeats: rows.filter((x) => x.attempt > 1).length,
      success,
      conflicts,
      errors: n - success - conflicts,
      mean: Math.round(ms.reduce((s, x) => s + x, 0) / n),
      p95: ms[Math.ceil(n * 0.95) - 1],
      p99: ms[Math.ceil(n * 0.99) - 1],
    };
  }
  writeFileSync(dir + "/load.json", JSON.stringify(stats, null, 2));
}
if (version() !== revision) throw Error("Código alterado durante a execução");
console.log(JSON.stringify(finish()));
