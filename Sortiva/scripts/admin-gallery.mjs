import { readdirSync, writeFileSync } from "node:fs";
const dir = "outputs/admin7/";
const files = readdirSync(dir)
  .filter((f) => /^(chromium|webkit)-\d+-[a-z]+\.png$/.test(f))
  .sort(
    (a, b) =>
      Number(!a.includes("dashboard")) - Number(!b.includes("dashboard")) ||
      a.localeCompare(b),
  );
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sortiva · Evidências da administração</title><style>body{font:16px system-ui;margin:4%;background:#100f19;color:#f6f4ff}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));gap:20px}a{color:#d3baff;text-decoration:none}main a{padding:16px;background:#211d30;border-radius:16px}img{display:block;width:100%;height:310px;object-fit:cover;object-position:top;margin-top:14px}select{font:inherit;padding:10px;margin:8px;border-radius:8px}p{color:#cec8de}</style><h1>Sortiva · Administração</h1><p>Homologação · Dados fictícios · Os painéis completos incluem gráficos, atividades e alertas. Abra uma captura para conferir a tela inteira.</p><p>Vendas em <a href="vendas.pdf">PDF</a> · <a href="vendas.xlsx">Excel</a> · <a href="vendas.csv">CSV</a></p><label>Navegador <select><option value="">Todos</option><option>Chromium</option><option>WebKit</option></select></label><main>${files.map((f) => '<a href="' + f + '">' + f.replace(".png", "").replaceAll("-", " · ") + '<img loading="lazy" src="' + f + '" alt="' + f + '"></a>').join("")}</main><script>document.querySelector("select").onchange=e=>document.querySelectorAll("main a").forEach(a=>a.hidden=!a.textContent.startsWith(e.target.value.toLowerCase()))</script></html>`;
writeFileSync(dir + "index.html", html);
console.log(files.length, "capturas");
