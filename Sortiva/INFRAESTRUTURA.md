# vinext-starter

A clean full-stack starter running on [vinext](https://github.com/cloudflare/vinext), with optional Cloudflare D1 and Drizzle support.

## Prerequisites

- Node.js `>=22.13.0`
- Portable: Windows, macOS, or Linux; no Bash required
- Managed Linux: managed Linux runtime with Bash, `flock`, `curl`, `sha256sum`, and GNU `timeout`
- Git and `tar` (including Windows `tar.exe`) are required for publishing; portable publication does not require Bash

## Sites Lifecycle

The Sites initializer copies the shared starter and selects managed-linux only when `SITES_MANAGED_LINUX_CONTAINER=1`; otherwise it selects portable. It saves the selection only in ignored `.sites-runtime/execution-profile.json`. Both profiles copy/configure first, then use the plugin's separate `install-dependencies.mjs` step to measure installation independently. Edit source under `app/` and follow the Sites skill for installation, preview, builds, and publishing.

Run `node <plugin-root>/scripts/configure-execution-profile.mjs` only when the profile is unknown for the current checkout and environment. Profile changes do not alter tracked source or require reinstalling otherwise-valid dependencies; restart an existing preview to use the new selection. Do not commit or upload `.sites-runtime/`.

This starter does not use `wrangler.jsonc`.

Publish archives outside the source checkout or under its ignored `outputs/` directory. Local `.env*`, `.dev.vars*`, TypeScript build state, and tool runtime directories are ignored; keep the hosting manifest, migrations, and authored scripts in source control.

`install:ci` runs `npm ci` once against the shared lockfile, disables parent-workspace discovery, and includes required dev/optional dependencies despite production/omit settings. Sharp defaults to prebuilt binaries unless explicitly configured otherwise. Do not overlap installers.

- **Portable:** Preserve host HOME, npm cache, registry, proxy, temporary paths, retry/concurrency settings, and lifecycle-script policy. Use `--prefer-offline --no-audit --no-fund`.
- **Managed Linux:** Use the existing project-local HOME/cache/tmp setup and Linux install lock, tarball preflight, and timeout. Restore the image-seeded npm cache only when its lockfile hash matches; retain network fallback. Builds keep their existing timeout. These helpers are not invoked by the portable profile.

`scripts/sites-env.mjs` preserves the caller's HOME, npm cache, proxy, XDG, and temporary-directory configuration while defaulting Wrangler and Miniflare state to the checkout. If npm reports an unwritable cache, select a writable path with `npm_config_cache` for that install. The `dev` and `start` scripts also keep Wrangler logs inside the checkout. Generated `.sites-runtime/` and `.wrangler/` directories are disposable and ignored by Git.

On portable, `npm run dev` uses `vinext dev` with HMR, starting at port 5173. Vinext records the running server in ignored `.vinext/` state, rejects an ordinary duplicate launch, and recovers stale state after a stopped process; exactly simultaneous starts can race. Pass `--port <port>` or `--hostname <host>` after `npm run dev --` when needed; keep portable previews on loopback.

For managed Linux browser QA, follow the Sites skill's managed preview reference. The daemon runs the project's Vite dev script with `--host 0.0.0.0 --port 4173 --strictPort`; use the CLI's returned URL. The ignored local profile survives the daemon's cleared environment.

The portable profile simulates ChatGPT sign-in only for loopback development requests. Visit `/signin-with-chatgpt?return_to=/` to sign in as `local_seedy` (`seedy@sites.test`, display name `Seedy`) and `/signout-with-chatgpt?return_to=/` to sign out. The development cookie preserves that identity across server restarts. Mock auth is disabled in the managed-linux profile and is not included in production builds; hosted authentication remains dispatch-owned.

The Worker uses `vinext/server/fetch-handler`, including Vinext's config-aware image handling. After building, `npm start` runs that Worker locally through Wrangler on `127.0.0.1`, sharing `.wrangler/state` with dev preview and local D1 migrations; it does not deploy the site or simulate sign-in. Use the URL printed by the server. Pass `npm start -- --port <port>` to select a different built-preview port.

Local previews use Miniflare's placeholder `Request.cf` metadata without a network lookup. Set `CLOUDFLARE_CF_FETCH_ENABLED=true` to opt into fetching preview metadata; this setting does not change hosted request metadata.

Local tool usage metrics are disabled by default. Set `WRANGLER_SEND_METRICS=true` to opt in.

## Included Shape

- edit site code under `app/`
- `app/chatgpt-auth.ts` provides optional dispatch-owned ChatGPT sign-in helpers
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `worker/index.ts` is the production Worker entrypoint and preserves request-scoped connector bindings
- `scripts/vite/` contains the maintained Vite integrations and the vendored Sites plugin license
- `scripts/connector-preview/` contains the local connector preview Worker and session helpers
- the remaining `scripts/` files select execution profiles and run installation, development, and builds; the plugin's helpers orchestrate the Sites lifecycle
- `dist/` contains generated deployment output; `.vinext/`, `.wrangler/`, and `.sites-runtime/` contain ignored local tool state
- `db/index.ts` reads the D1 binding from the Cloudflare Worker environment
- `db/schema.ts` starts intentionally empty
- `@cloudflare/workers-types` provides Worker types; `cloudflare-env.d.ts` declares optional `DB`/`BUCKET` bindings—update these declarations if binding names change
- `examples/d1/` contains an optional D1 example surface
- `drizzle.config.ts` supports local migration generation when needed

## Workspace Auth Headers

Signed-in visitors receive both `oai-authenticated-user-id` and `oai-authenticated-user-email`. Private Sites require every visitor to sign in; public Sites may also have anonymous visitors, for whom neither header is present.

The user ID is stable for the same user on the same Site and different across Sites. Use it as the durable user key; use email and name for display or contact purposes.

SIWC-authenticated workspace sites may also receive `oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty `name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by `oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const userId = requestHeaders.get("oai-authenticated-user-id");
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use the returned `userId` as the stable user key for user-owned records; do not use email as a durable identifier.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send anonymous visitors through Sign in with ChatGPT.
- In a Server Component, start sign-in with `<a href={chatGPTSignInPath(returnTo)} target="_top">`. The auth helper module is server-only; do not import it into a Client Component.
- Do not use `fetch`, XHR, a client-side router, or a framework link that can prefetch the sign-in route. SIWC must start as a top-level navigation.
- Never request the AuthAPI authorization endpoint directly. The dispatch-owned `/signin-with-chatgpt` route must start the SIWC flow.
- Use `chatGPTSignOutPath(returnTo)` for browser sign-out links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the OAuth cookies, and identity header injection. Do not implement app routes for those reserved paths. Routes that do not import and call the helper remain anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the Sites hosting platform's access policy controls for workspace-wide restrictions, or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write actions tied to the current ChatGPT user. Leave public content anonymous.

## Local D1 migrations

For a D1-backed local preview, generate SQL with `npm run db:generate`. Build once through the Sites skill's build entrypoint (or `npm run build` for standalone use) to generate `dist/server/wrangler.json`, rebuilding if bindings change. From the project root, apply each pending migration in order:

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_example.sql
```

Replace the filename with the pending migration and `DB` with your D1 binding name if different. Use `.wrangler/state`, not `.wrangler/state/v3`; Wrangler adds the versioned directories. Do not replay migrations already applied locally. This updates only the preview database; publishing applies production migrations separately.

## Diagnostic Commands

- `npm run install:ci`: perform the one locked dependency install
- `npm run dev`: start the Vite/Vinext development server
- `npm run build`: build the deployable Sites artifact
- `npm run start`: preview the built Worker locally with D1/R2 support
- `npm run db:generate`: generate Drizzle migrations after schema changes

When using the Sites plugin, follow its skill instructions for installation, builds, and publishing. These npm commands remain available for standalone use.

The portable build runs Vinext directly without a host `timeout` command. The managed-linux build uses `scripts/build-verified.sh` and its existing `SITES_BUILD_TIMEOUT` setting.

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)

## Sortiva — integridade da roleta (Etapa 01.1)

Em bancos novos, scripts/init-local.sql inicializa a estrutura completa. Para uma base anterior à Etapa 01.1, aplique uma única vez a migração drizzle/0001_petite_landau.sql antes de servir o código novo. A migração mantém o histórico e cria gatilhos que rejeitam UPDATE e DELETE em linhas iniciadas. Listas apagadas por versões antigas não podem ser recuperadas. A nova versão conserva os nomes no banco após o término e omite a lista no histórico público.

A rota POST autenticada usa o identificador do cadastro e escolhe uma posição por amostragem uniforme com rejeição usando crypto.getRandomValues. Um único UPDATE condicional confere a lista, o total, o estado pendente e a ausência de outro sorteio ativo. A primeira gravação bem-sucedida fixa o resultado. O cliente não fornece a posição. Repetições e solicitações concorrentes incompatíveis recebem 409.

O compromisso SHA-256 é calculado sobre JSON.stringify(["sortiva-v1", id, ends, rosterHash, winner, nonce]), em UTF-8. rosterHash é o SHA-256 do JSON da lista ordenada, em hexadecimal minúsculo. O segredo aleatório usa dois UUIDs independentes. O cliente verifica a lista, a prova e o compromisso que observou. O histórico de registros antigos sem compromisso continua acessível. O compromisso demonstra consistência com a escolha fixada. Ele não comprova por si só a imparcialidade do servidor, nem protege contra substituição integral por um operador com controle do banco e do código. Não há registro externo de compromissos.

Em um giro de 15 s, a trajetória comum dura 13,2 s. O GET usa o relógio do servidor. Nos últimos 1,8 s ele pode fornecer o vencedor e o segredo para a frenagem, antes da divulgação no histórico. Nesse intervalo o resultado já é dedutível e não é confidencial. Atrasos de rede podem prolongar a animação local além do horário oficial. Se a resposta atrasar, a roleta mantém a velocidade e freia a partir da posição corrente depois da verificação. Nenhuma recuperação visual executa um novo início.

Para reproduzir em Windows com Node 24 e Chrome instalado, execute os comandos abaixo a partir da raiz do projeto.

    npm.cmd install --prefix outputs/qa playwright-core --no-audit --no-fund
    npm.cmd run typecheck
    npm.cmd run lint
    npm.cmd run build
    node --test app/spin.test.mjs
    node scripts/audit-wheel.mjs

O script sobe o build em loopback com Wrangler local, armazenamento D1 temporário e ADMIN_SHA256 definido apenas nesse Worker a partir de uma senha aleatória. Não configure essa credencial de teste no ambiente normal. O teste cria dados sintéticos no banco isolado, grava capturas e report.json em outputs/audit-<timestamp> e encerra o Worker. Falhas de conexão provocadas pelo teste e o conflito HTTP 409 esperado ficam separados dos erros inesperados.

## Etapa 02 — sorteios numerados

Para bases da versão 01.1, aplique drizzle/0002_graceful_namora.sql antes de iniciar a nova versão. Para uma base local vazia, npm.cmd run db:local cria todas as tabelas. A migração mantém draws e acrescenta seis tabelas. A API de administração usa a mesma autenticação do cadastro por participantes. O backend permite a modalidade em desenvolvimento e em Workers de homologação explicitamente configurados com SORTIVA_STAGE=homologacao. Deixe essa variável ausente em produção.

A configuração guarda o valor unitário em centavos, imagens JPEG reduzidas, regras, horários de Brasília (UTC−3) e intervalo de inteiros. O par (drawId, number) identifica cada número. A ausência de registro em numbered_tickets representa disponibilidade. A interface lê 50 posições por página e mostra reservas vencidas como disponíveis. Antes de reaproveitar uma posição expirada, a futura operação de reserva deverá atualizar a linha condicionalmente em transação. Os limites por pedido e por participante são configurações a serem aplicadas no futuro fluxo de pedidos. O valor potencial é o total de posições vezes o valor unitário. A arrecadação confirmada soma as posições vendidas ao preço fixado.

Agendamento, abertura, encerramento por horário e finalização são derivados pelo servidor. A data prevista não dispara o sorteio automaticamente. O administrador pode iniciar um sorteio encerrado quando houver vendas e nenhuma reserva ativa. O resultado fica na gestão dos numerados. A modalidade original mantém sua roleta. Alterações usam a versão lida pelo administrador e cada gravação produz uma entrada em numbered_audit na mesma transação. Configurações com pedidos ou números materializados ficam protegidas. Duplicar copia o cadastro sem os vínculos e sem datas.

O modelo prevê uma única conta recebedora configurada no servidor. Não há cobrança, webhook ou rotina financeira ativa. Na integração futura, validar a assinatura antes de registrar pix_events, usar o identificador único do evento para idempotência, conferir valor e vínculo com o pedido no servidor e confirmar somente as reservas pertencentes ao pedido dentro do prazo. Uma confirmação tardia deve seguir para análise e eventual devolução sem tomar números já liberados. A conciliação e o identificador da devolução pertencem à cobrança. Não há loja pública nesta etapa.

Para reproduzir os testes com as dependências locais da Etapa 01.1 e Chrome instalado, execute na raiz do projeto.

    node --import tsx --test app/numbered.test.mjs app/spin.test.mjs
    npm.cmd run typecheck
    npm.cmd run lint
    npm.cmd run build
    node scripts/audit-wheel.mjs
    node scripts/audit-wheel.mjs --numbered

Cada auditoria do navegador usa uma instância isolada com credencial temporária e estado local próprio em outputs. A segunda habilita a configuração de homologação exclusivamente nessa instância.

## Etapa 03 — página pública em homologação

Aplique drizzle/0003_chemical_hannibal_king.sql uma vez em bases da Etapa 02. A tabela numbered_links atribui uma URL pública permanente a cada sorteio. Novos cadastros recebem o título normalizado e um sufixo aleatório. Os anteriores recebem um endereço único com prefixo sorteio. A edição preserva o endereço. A exclusão de um rascunho remove seu vínculo. Rascunhos só podem ser pré-visualizados pelo administrador autenticado.

A página /sorteio/[slug] e os endpoints /api/publico/[slug] usam a restrição de ambiente da etapa anterior. GET retorna informações públicas ou a imagem solicitada. POST consulta a faixa de números, confere os números locais e pode calcular uma revisão. O POST não grava no banco. A disponibilidade é consultada a cada seis segundos quando a página está visível e também no retorno à aba e ao revisar. A seleção em memória dura até recarregar a página. A revisão aleatória mostra uma amostra de até cinco posições, sem compromisso de atribuição. O limite cumulativo por pessoa depende da identificação futura. Nenhuma informação de comprador é publicada no resultado.

O painel usual funciona em http://127.0.0.1:5173/. A demonstração tem banco D1 independente em outputs/public-demo/state, credencial administrativa local e imagens ilustrativas em scripts/demo-images. O exemplo contém registros sintéticos exclusivamente para testar estados. Em outro terminal, com o build já concluído, execute os comandos seguintes para preparar e iniciar a demonstração.

    node scripts/demo-public.mjs --init
    node scripts/demo-public.mjs

Acesse http://127.0.0.1:5293/sorteio/fone-aura-prata e http://127.0.0.1:5293/. O exemplo usa prazo de 30 dias desde a inicialização. Encerre esse Worker antes de refazer o build, pois ele mantém o diretório dist aberto no Windows.

    node --import tsx --test app/spin.test.mjs app/numbered.test.mjs app/public.test.mjs
    node scripts/audit-public.mjs
    node scripts/audit-touch.mjs
    node scripts/audit-availability.mjs

Os três últimos testes usam a demonstração em execução. O teste de disponibilidade altera temporariamente dois números apenas nesse banco e os libera no fim. Os testes de autenticação e regressão da Etapa 02 continuam aplicáveis. Para validar cartões de compartilhamento externos, será necessário um endereço de homologação acessível ao serviço de pré-visualização. O endereço de loopback é local.

## Etapa 04 — Pedidos em homologação

Aplique a sequência de migrations até 0004_safe_layla_miller.sql em bancos geridos pelo Drizzle. Para as bases locais criadas por scripts/init-local.sql, reaplique o inicializador idempotente no diretório de estado correspondente. Não execute os dois caminhos sobre a mesma base. Guarde CHECKOUT_SECRET (32 bytes aleatórios em hexadecimal) em segredo no Worker e em .dev.vars no desenvolvimento. Sua troca exige migrar os identificadores por CPF e os contatos cifrados. A modalidade paga continua bloqueada em produção.

A sessão do comprador usa cookie HttpOnly de 30 dias. Perder o cookie impede a recuperação. A referência pública não autoriza acesso. O CPF é validado matematicamente e transformado em HMAC para controlar limites, sem verificar titularidade. O nome permite localizar o comprador no painel autenticado. WhatsApp e e-mail destinam-se ao atendimento e ficam cifrados com AES-GCM. O servidor mantém máscaras e registra o hash do regulamento e o instante do aceite. A manutenção apaga contato e máscaras e substitui o nome decorridos 30 dias do vencimento de pedidos expirados ou cancelados. Os vínculos pseudonimizados, valores, números e eventos permanecem para auditoria. Não há descarte automático de pedidos pagos, em análise ou reembolsados. Definir a retenção definitiva antes de operar com dados reais.

A criação usa batch transacional do D1 e gatilhos para validar o sorteio, limite acumulado, sessão e preço, atribuir os números e auditar. A chave composta do bilhete impede dupla ocupação. Uma chave por sessão com assinatura do conteúdo identifica reenvios. O checkout repete até duas vezes respostas de gateway 502, 503 ou 504 sem JSON em reservas e recuperação. Não cobra e não confirma pagamentos.

Durante npm run dev e node scripts/demo-public.mjs, a manutenção local roda a cada 15 segundos. Na futura hospedagem configure um Cron Trigger do Worker com expressão `* * * * *`, binding DB e SORTIVA_STAGE=homologacao. Verifique a execução de scheduled e monitore falhas. O mesmo processamento ocorre nas operações de pedidos. Após uma interrupção, os vencimentos persistidos permitem recuperar atrasos. Uma cobrança sem conciliação mantém os bilhetes bloqueados e direciona o pedido vencido para análise. O processamento financeiro está fora desta etapa.

A demonstração em 127.0.0.1:5293 usa outputs/public-demo/state. Os 380 registros sintéticos da etapa anterior entram nos totais, mas não possuem ficha de comprador para a lista detalhada. Para repetir a validação use node scripts/audit-orders.mjs e node scripts/audit-orders.mjs --ui após o build, com os navegadores e Playwright disponíveis em outputs/qa. Cada execução cria uma base separada.
## Revisão local da Etapa 09.1

O teste usa o bundle de produção, workerd via Miniflare, SQLite local compatível com D1, arquivos estáticos e bindings explícitos. O proxy HTTP de loopback admite 16 solicitações ativas por instância e enfileira as demais. Essa escolha altera as latências e a concorrência efetiva. O ambiente não reproduz CPU faturada, rede, contenção entre regiões, memória do isolate nem limites contratuais.

|Operação|Avaliação e ação antes da implantação|
|---|---|
|Congelar 100 mil números|A escrita transacional e as leituras competem no D1 local. Medir linhas escritas, índices, banco, CPU e tempo por consulta em homologação. Se exceder a cota, avaliar preparação em lotes com validação atômica final antes da seleção.|
|Selecionar e persistir|Web Crypto e SQL funcionam localmente. Revalidar concorrência, idempotência, recuperação e persistência em D1 remoto.|
|Conciliação e expiração|Validar [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), sobreposição, atraso, segredos, limites e indisponibilidade do provedor. O temporizador local não comprova execução agendada externa.|
|CSV, relatórios e PDFs|Medir pico de memória e CPU com documentos grandes. Preferir fluxo incremental para exportações e armazenamento temporário protegido se necessário.|
|Imagens|Validar tamanho após codificação, corpo da requisição e linha do banco. Avaliar armazenamento de objetos para imagens grandes.|
|Históricos|A página limita o retorno. Agregações e busca textual ainda podem ler muitas linhas. Medir custo e duração reais, especialmente na migração.|
|Dependências|Manter SQLite de Node, Playwright, Miniflare e ferramentas de build na máquina de teste. Conferir [compatibilidade Node](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) do bundle e a data de compatibilidade antes da publicação.|

Referências de planejamento em [Workers](https://developers.cloudflare.com/workers/platform/limits/) e [D1](https://developers.cloudflare.com/d1/platform/limits/). Memória de 128 MB por isolate, CPU de 10 ms no Free e 30 s por padrão no Paid com ajuste até 5 min. Entrada de 100 MB em Free e Pro. Evitar respostas grandes em memória. D1 limita consulta a 30 s, SQL a 100 KB, 100 parâmetros e linha ou valor a 2 MB. Até 1.000 consultas por invocação no Free e 10 mil no Paid, 500 MB ou 10 GB por banco respectivamente. Verificar cotas vigentes e consumo por linha. Apuração, exportação e processamento periódico podem exigir plano pago ou adaptação. Compatibilidade em implantação permanece sem validação.

