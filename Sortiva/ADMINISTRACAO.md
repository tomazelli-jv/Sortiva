# Administração do Sortiva

## Operação local

A demonstração usa http://127.0.0.1:5293/admin e http://127.0.0.1:5293/sorteio/fone-aura-prata. Execute `npm.cmd run build` com o servidor parado, depois `node scripts/demo-public.mjs`. A base de demonstração fica em `outputs/public-demo/state`. A migration 0007 foi aplicada exclusivamente à demonstração isolada e aos bancos de teste. O script `node scripts/admin-demo.mjs --demo` verifica o marcador da demonstração, instala o SQL idempotente e adiciona cinco sorteios simulados uma única vez. O comprador de teste pode renovar a reserva com `node scripts/preparar-comprador.mjs`.

## Navegação e filtros

Após entrar, o administrador vê o Dashboard. Sorteios mantém os dois cadastros existentes. Pedidos e Financeiro abrem o detalhe autorizado e consultam o pagamento pelo fluxo de conciliação existente. Participantes usa a identidade protegida do pedido, sem cadastro paralelo. A busca por CPF completo calcula o mesmo HMAC usado no checkout. Histórico oferece consulta de sorteios encerrados, cancelados e realizados. O resultado só é mostrado após o término. Configurações guarda dados do organizador, atendimento e padrões de novos cadastros. O horário é fixo em São Paulo para preservar o calendário dos sorteios e regulamentos existentes.

Filtros enviados por POST, sem CPF na URL. Os atalhos delimitam intervalos semiabertos no fuso UTC−03. O fim do período personalizado inclui o último dia. Períodos em curso terminam no instante da consulta. A comparação usa a janela imediatamente anterior de igual duração. Sem referência positiva a comparação fica indisponível. Estoque, alertas e situação dos sorteios são fotografias atuais. A atividade recente segue sorteio e período. A origem padrão exclui registros sem ficha. A área antiga da demonstração aparece como origem própria e nunca entra na contagem de pessoas.

## Cálculo e conciliação

Valores armazenados e somados em centavos. A view ops_orders reúne pedidos, fichas e Pix. O módulo admin-query centraliza a apuração. Cada pedido com data de confirmação contribui uma vez para o bruto na data de pagamento registrada, mesmo que seja reembolsado depois. O sistema registra a confirmação local feita pela conciliação. O instante do banco do pagador pode ser diferente.

* Taxa conhecida equivale ao bruto menos o líquido comunicado na confirmação válida. A primeira taxa conhecida é preservada. A ausência de taxa marca o líquido como provisório.
* A tabela admin_refunds registra a diferença positiva em relação ao maior reembolso acumulado já observado, uma vez por pedido e valor acumulado. O período usa a verificação do provedor. O contrato atual não informa uma série de datas individuais de devolução. Movimentos anteriores sem data só entram em Todo o período. Vários incrementos entre verificações aparecem juntos.
* Receita líquida equivale ao bruto menos as taxas conhecidas e as devoluções da janela. Pode ser negativa. Não mede lucro.
* Ticket médio divide bruto por confirmações, arredondado ao centavo. Conversão divide pedidos criados no intervalo com confirmação até a consulta pelo total criado nesse intervalo. Sem denominador, o valor fica indisponível.
* Compradores únicos são identidades protegidas distintas com pagamento confirmado e ficha. Vendas representam quantidades confirmadas na janela. O estoque atual é calculado pelos bilhetes vendidos, bloqueados e reservas vigentes. A capacidade comercializável multiplicada pelo preço determina o potencial. O fluxo financeiro não transfere bilhetes.
* O quadro por situação considera a coorte de criação no estado atual. O detalhamento inclui pedidos com criação, confirmação ou devolução no intervalo. A coluna Valor mostra o valor original do pedido. As colunas Bruto, Taxa, Devoluções e Líquido consideram a janela selecionada. Os totais financeiros seguem cada data de evento. A aba Devoluções exige movimento no período.

## Consultas e arquivos

Os cinco gráficos usam SVG e CSS nativos, com consulta textual e suporte ao teclado. Isso evita uma dependência gráfica no cliente. A série tem limite de 1.500 grupos com movimento. A lista de sorteios inclui os 500 mais recentemente atualizados. Alertas mostram até 30 pedidos e 20 cobranças sem vínculo.

Os seis relatórios cobrem vendas agregadas, pedidos, pessoas, ocupação, conciliação e números vinculados. O relatório de números consulta bilhetes materializados vinculados a pedidos. Números livres não geram linhas. A listagem usa LIMIT e OFFSET com 10, 25 ou 50 registros. A área do comprador envia seis itens por página. A verificação de contato e o filtro ainda percorrem os pedidos candidatos daquela identidade no servidor.

O servidor refaz a consulta filtrada para exportar. CSV usa BOM UTF-8, ponto e vírgula e escape de fórmulas. Excel usa texto explícito para identificadores, valores numéricos para moeda, filtro e títulos congelados. PDF em paisagem repete os cabeçalhos e limita o espaço de cada célula a duas linhas. Prefira Excel para textos longos. O limite é de 1.500 registros no PDF e 15.000 no Excel e CSV. A geração ocorre em memória. Para volumes maiores, divida o período. Os exemplos ficam em outputs/admin7.

## Segurança

O servidor exige sessão de administrador no D1, cookie HttpOnly SameSite Strict com Secure em HTTPS, cabeçalho específico e validação de origem. Respostas privadas usam no-store. Sessões expiram em oito horas e são revogadas ao sair. O log registra acessos, ações, pesquisa por documento, configurações e exportações sem registrar a credencial ou o CPF pesquisado.

Para rotacionar, gere uma credencial aleatória independente em um gerenciador e configure apenas o digest SHA-256 correspondente no segredo do ambiente. Em desenvolvimento use ADMIN_SHA256. Fora da homologação e do loopback o servidor exige ADMIN_PRODUCTION_SHA256 e recusa igualdade com o digest de desenvolvimento configurado. A referência de desenvolvimento é obrigatória para essa verificação. Mantenha o bloqueio de produção na ausência dela e mantenha o segredo de produção fora do repositório. Reiniciar com outro digest invalida a autenticação anterior. A modalidade paga continua bloqueada fora da homologação. Não publique a demonstração.

## Validação

Execute `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run build`, `node --import tsx scripts/admin-bench.mjs` e `node --import tsx scripts/audit-orders.mjs --pix --admin`. Os testes usam SQLite em memória ou Worker com D1 temporário e senha efêmera. A suíte do painel usa Chromium e WebKit. A galeria fica em outputs/admin7.

O cenário por competência teve 50 pedidos em janeiro, 42 confirmações em fevereiro, bruto de R$ 1.325,00 e taxas conhecidas de R$ 15,99. O líquido provisório de fevereiro foi R$ 1.309,01. Março registrou R$ 51,00 de devoluções. Abril ficou vazio. A conversão de janeiro foi 84%.

| Carga | Dashboard | Filtro | Vendas | CSV de pedidos |
| --- | ---: | ---: | ---: | ---: |
| 10 sorteios e 1.000 pedidos | 32 ms | 10 ms | 22 ms | 78 ms |
| 100 sorteios e 10.000 pedidos | 400 ms | 56 ms | 125 ms | 490 ms |
| Consultas SQL | 11 | 11 | 4 | 6 |

Última execução por carga, com 1.000 identidades sintéticas e capacidade lógica de 100.000 números por sorteio. O modelo é esparso. Os tempos medem a função do backend em SQLite local com serialização. Excluem autenticação HTTP, rede, D1 remoto e pintura do navegador. Não constituem previsão de produção.

Os testes móveis de compra injetam um 503 controlado e conferem a mesma chave idempotente. O teste de indisponibilidade de tabela simula outra falha deliberada. Não há repetição automática da auditoria administrativa.

## Arquivos da etapa

* Interface e rotas em `app/admin/page.tsx`, `app/admin-shell.tsx`, `app/admin-charts.tsx`, `app/admin.css`, `app/page.tsx`, `app/numbered-panel.tsx`, `app/numbered-wizard.tsx`, `app/order-panel.tsx`, `app/sorteio/[slug]/page.tsx` e `app/meus-numeros/page.tsx`.
* Backend em `app/api/route.ts`, `app/api/pedidos/route.ts`, `app/api/pedidos/area/route.ts`, `app/administration.ts`, `app/admin-session.ts`, `app/admin-query.ts`, `app/admin-model.ts`, `app/admin-export.ts`, `app/finance.ts` e `worker/index.ts`.
* Persistência em `db/numbered.ts`, `drizzle/0007_admin.sql`, `drizzle/meta/0007_snapshot.json`, `drizzle/meta/_journal.json` e `scripts/init-local.sql`. Dependência fflate em `package.json` e `package-lock.json`.
* Demonstração e auditoria em `scripts/admin-demo.mjs`, `scripts/admin-bench.mjs`, `scripts/admin-gallery.mjs`, `scripts/audit-admin.mjs`, `scripts/audit-buyer.mjs`, `scripts/audit-orders.mjs`, `scripts/audit-wheel.mjs`, `scripts/buyer-visual.mjs`, `scripts/orders-browser.mjs` e `outputs/smoke6.mjs`.
* [Galeria de evidências](outputs/admin7/index.html), [PDF](outputs/admin7/vendas.pdf), [Excel](outputs/admin7/vendas.xlsx) e [CSV](outputs/admin7/vendas.csv). As capturas usam a base temporária da auditoria. O painel da demonstração local também inclui os registros do Fone Aura.

Continuam pendentes homologação Asaas Sandbox, provedor oficial de OTP, validação da hospedagem, regularização comercial e aprovação do intermediador. A integração da roleta com os números pagos continua fora desta etapa.
