# Sortiva · apuração numerada em homologação

## Operação

Use /admin no servidor local da demonstração. A apuração exige sessão administrativa, origem válida e ambiente local isolado com Pix simulado. A modalidade paga permanece bloqueada em produção.

1. Encerre as vendas. O encerramento impede novos pedidos e preserva as reservas válidas. Confira pedidos e conciliação antes de iniciar. Aguarde a resolução de reservas e pagamentos em trânsito.
2. Abra a preparação. Confira totais, regulamento, participantes e números. A consulta usa páginas de dez compradores. Filtre a exportação CSV para até dez mil compradores.
3. Confirme a apuração. Aguarde a contagem 3–2–1 e o giro. Som e tela cheia dependem do navegador e de interação. Os confetes aparecem após a parada.
4. Confira o registro e publique explicitamente. Antes disso o resultado fica restrito à administração. A rota /sorteio/<slug>/resultado retorna 404 até a publicação. Depois, a página pública exibe dados mascarados e a área autenticada identifica o pedido vencedor. Consulte o histórico e o PDF administrativo.
5. Para reapresentar, escolha a reprodução identificada na tela. Ela usa o resultado salvo, sem nova escolha, cobrança ou mudança de faturamento.

## Quem participa

Cada número vendido corresponde a uma entrada. O número deve constar no pedido pago do mesmo sorteio e estar vinculado ao mesmo comprador, pedido e confirmação. Exigem-se identidade interna protegida, dados de exibição válidos, pagamento dentro do prazo e Pix simulado conciliado pelo valor integral de quantidade × preço unitário. Homônimos não são agrupados pelo nome. Pedidos distintos da mesma identidade somam chances.

Números livres, bloqueados, reservados, expirados, cancelados ou integralmente devolvidos não participam. Pendências de confirmação, processamento em curso, revisão, pagamento tardio, devolução parcial ou vínculos inconsistentes impedem a apuração até resolução. Não se completa cadastro legado com dados inventados. É necessário pelo menos um elegível. Com venda integral exigida, o total elegível deve atingir a capacidade menos os bloqueados. Essa opção é explícita, sem interpretação automática do texto do regulamento.

A chance é a quantidade elegível do comprador dividida pelo total elegível. Com 10, 5, 3 e 2 números entre 20, as chances são 50%, 25%, 15% e 10%.

## Registro e recuperação

A migration incremental drizzle/0008_draws.sql foi aplicada na demonstração isolada e nas bases temporárias de testes. As visões draw_paid, draw_eligible e draw_issues alimentam a preparação. O banco revalida os bloqueios e congela a lista na gravação de draw_runs. draw_entries guarda índice ordenado a partir de zero, número, pedido, identidade protegida, exibição mascarada e confirmação. Há unicidade por sorteio e por número na execução. Alterações financeiras posteriores ficam auditadas e não mudam o conjunto.

O servidor calcula SHA-256 de blocos ordenados de 2.500 entradas e vincula os resumos à execução, ao regulamento, ao encerramento e à quantidade. Usa crypto.getRandomValues em inteiros de 32 bits. Para N entradas, descarta valores a partir de floor(2^32 / N) × N e usa o resto da divisão por N como índice. O navegador não fornece o índice. draw_results admite um resultado por execução, vinculado à entrada. Em concorrência, só a primeira gravação válida prevalece. O banco bloqueia alteração e exclusão dos registros de apuração. draw_marks registra revelação e publicação. draw_events guarda a trilha operacional.

Em caso de perda de rede, resposta ou sessão, reabra a mesma URL e autentique-se se necessário. Se houve congelamento sem resultado gravado, retome a execução congelada. Se já existe resultado, a consulta recupera o mesmo registro. O relógio do servidor controla a liberação e a primeira consulta administrativa após o prazo registra a revelação. A publicação é idempotente. Uma falha de animação não cancela a decisão.

## Apresentação e limites

Até 20 entradas aparecem nomes e números. De 21 a 32, aparecem números e o nome em destaque. Acima disso são exibidas 24 faixas de índices com exemplos reais. Na desaceleração final a faixa vencedora mostra a entrada oficial. A agulha e o destaque usam o ângulo do disco. A seleção sempre abrange a lista completa, independentemente do desenho.

O compromisso SHA-256 vincula versão, referência, prazo, resumo, número e segredo aleatório. Permite conferir coerência após a revelação. Não prova a qualidade da fonte aleatória nem certifica externamente a lista. Nos últimos cerca de 1,8 s, o navegador administrativo pode deduzir o destino pelos dados ou pela trajetória. Com atraso da API, o giro pode se prolongar. Uma conta administrativa compartilhada não identifica qual pessoa atuou. A proteção pressupõe controle confiável do servidor e do banco.

## Reprodução dos testes

Na raiz do projeto, com dependências e navegadores Playwright instalados, execute cada comando separadamente.

```powershell
npm run typecheck
npm run lint
npm run build
node --import tsx scripts/draw-bench.mjs
node --import tsx scripts/audit-orders.mjs --pix --draw
node --import tsx scripts/audit-orders.mjs --pix --scale
node scripts/draw-gallery.mjs
```

Para servir a demonstração use `node scripts/demo-public.mjs`. Para criar três novas instâncias locais com IDs próprios use `node scripts/draw-demo.mjs --new-demo8`. Guarde as URLs impressas. Não há redefinição de vencedor.

## Medições locais

Em SQLite em memória, tempos em ms e memória RSS do processo Node, incluindo preparação dos dados.

|Entradas|Preparação|Consulta de pessoas|Início completo|Repetição|RSS MiB|
|---:|---:|---:|---:|---:|---:|
|10.000|85|107|270|7|109|
|100.000|879|1094|2548|13|235|

No D1 local com 100 mil, preparação e tabela levaram 1.943 ms no Chromium e 1.527 ms na consulta do WebKit. O início levou 4.446 ms. A amostra de animação em viewport móvel registrou 61 e 38 quadros/s respectivamente. São medições locais curtas, sem garantia para aparelhos físicos ou hospedagem. Houve HTTP 503 no Wrangler ao consultar andamento durante a gravação. A tela suspende essa consulta durante a confirmação. A repetição passou nos dois motores.

As 20 requisições concorrentes em duas sessões produziram um único resultado. Recarga, reinício do Worker, perda de resposta e três reproduções preservaram a decisão. Consulte outputs/bench8final.log, outputs/scale8final.log, outputs/test8final.log e outputs/r8-*.log. A [galeria](outputs/draw8/index.html) reúne capturas, vídeo sem áudio e PDF de execuções independentes.

## Arquivos da etapa

- Banco e inicialização — db/numbered.ts, drizzle/0008_draws.sql, drizzle/meta/0008_snapshot.json, drizzle/meta/_journal.json e scripts/init-local.sql.
- Apuração — app/draw-engine.ts, app/draw-report.ts, app/api/route.ts, app/api/numbered.ts, app/apuracao/{page.tsx,disc.tsx,show.css} e app/wheel.tsx.
- Gestão — app/numbered.ts, app/numbered-wizard.tsx, app/numbered-panel.tsx, app/admin-shell.tsx, app/admin-model.ts, app/admin-charts.tsx, app/administration.ts e app/page.tsx.
- Consulta — app/public-data.ts, app/public-model.ts, app/storefront.tsx, app/sorteio/[slug]/resultado/page.tsx, app/api/pedidos/area/route.ts e app/meus-numeros/page.tsx.
- Validação e demonstração — app/numbered.test.mjs, app/public.test.mjs, scripts/{draw-demo,draw-bench,draw-scale,audit-draw,audit-orders,draw-gallery}.mjs e SORTEIOS.md.

## Pendências externas

Homologação do Asaas Sandbox, configuração do provedor oficial de OTP, validação da infraestrutura de hospedagem, regularização da modalidade comercial e aprovação do intermediador financeiro. Nenhum pagamento, estorno ou envio real integra estes testes.

## Fechamento da validação

280 verificações aprovadas, zero reprovadas e zero ignoradas no consolidado das últimas execuções de cada suíte. Foram 228 de regressão ao longo da etapa, 17 de regras e volumes, 31 de integração e 4 de escala. TypeScript, ESLint e build passaram. Em 100 mil entradas, o congelamento SQL levou 1.700 ms. A seleção isolada pela função uniform levou em média 4,68 microssegundos em dez mil chamadas no Node (outputs/selection8.log), sem incluir persistência. A amostra de desktop registrou 60 quadros/s no Chromium e 27 no WebKit. A fluidez varia por motor e carga.
