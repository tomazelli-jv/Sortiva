# Sortiva · Estabilização da Etapa 09.1

31 de dezembro de 2026 · ambiente local em Windows · dados fictícios

## Resultado local

O comando `npm.cmd run test:all` aprovou 334 verificações, 300 anteriores e 34 adicionais, em 22 min 00,579 s. Zero falhas e zero ignoradas. A assinatura 4f7126101b7e3b9cfd71b03dff03394edb3c51129355b95f13361faa2c9fdc68 permaneceu igual no início e no fim. TypeScript e build passaram. O ESLint registrou zero erros e dois avisos, dependência de efeito em app/meus-numeros/page.tsx e aria-description em app/storefront.tsx. Houve cobertura em Chromium, Firefox e WebKit. A tentativa anterior parou no build por bloqueio de dist no Windows e não entrou na contagem.

As três rodadas A–I tiveram 1.088 chamadas cada, 1.039 com sucesso e 49 conflitos previstos por rodada. No total, 3.264 chamadas, 3.117 sucessos e 147 conflitos. Nenhuma falha inesperada ou reenvio. Os cinco 503 inesperados da versão antiga não se repetiram. Duas respostas 503 deliberadas da suíte de pedidos testaram rollback e indisponibilidade de tabela. A falha sintética de navegador não é uma resposta do servidor. O relatório de integridade de 20 bases não encontrou anomalias verificadas. Não foram identificados defeitos locais críticos ou altos nos testes. Mantêm-se como riscos as latências sob fila e o custo dos históricos antigos. A estabilidade foi demonstrada na configuração controlada, sem atribuir causa definitiva aos quatro casos antigos sem rastreio suficiente.

Com 50 mil compras, a referência levou 15.257 ms e a API paginada 1.291 ms para os seis cartões, 1.308 ms na página seguinte e 1.304 ms na consulta profunda. A resposta inicial tinha 1.703 bytes. O processo workerd local chegou a cerca de 128 MiB de conjunto de trabalho máximo observado no Windows, incluindo runtime, serviços simulados e banco. Não equivale à memória de um isolate. A referência variou 45,52 MiB no heap do cliente nesse volume. Não se pode calcular economia de memória isolada a partir dos dois processos.

[Resumo](outputs/qa9-1798715388999/summary.json) · [Integridade](outputs/qa9-1798715388999/integrity.json) · [Medições](outputs/qa9-1798715388999/medicoes.md) · [Memória local](outputs/qa9-1798715388999/workerd.csv) · [Galeria com 255 capturas](outputs/galeria91.html)

Servidor de avaliação em [Administração](http://127.0.0.1:5293/admin), [Comprador](http://127.0.0.1:5293/meus-numeros) e [Vitrine](http://127.0.0.1:5293/sorteio/fone-aura-prata). Roletas de [20](http://127.0.0.1:5293/apuracao?id=e5e9e8b6-710e-4304-949a-3619e6c0d498), [700](http://127.0.0.1:5293/apuracao?id=c0e53f8a-5e78-48d5-8a0f-c138e6983b45) e [80 mil](http://127.0.0.1:5293/apuracao?id=f54a7e0e-c99b-4f7a-a927-b4a57a8734b8). As seis rotas responderam HTTP 200.

## Diagnóstico de disponibilidade

A [auditoria anterior](AUDITORIA_GERAL.md) contou cinco respostas 503 inesperadas, três em reservas, uma no comprador e uma no webhook. Nesta última houve evidência de reinicialização do servidor. O proxy de desenvolvimento do Wrangler instalado, em node_modules/wrangler/templates/startDevWorker/ProxyWorker.ts, trata indisponibilidade durante a troca de runtime. Os registros antigos não demonstram qual arquivo acionou a troca nem comprovam uma causa única para as outras quatro falhas. Concorrência, bloqueio do banco, chamadas administrativas e gravação de evidências foram avaliados em conjunto e separadamente nos testes de carga. Não há comprovação de que cada 503 tenha vindo do D1 ou do observador de arquivos.

Os pré-testes também produziram conexões interrompidas sem resposta HTTP no acesso direto ao runtime. Houve 32 falhas de transporte entre 100 reservas em uma das execuções. Outro reset ocorreu depois da geração síncrona da base de 100 mil números. Essas ocorrências são anteriores à regressão e não são respostas 503. Evidências locais em outputs/s91c.log e outputs/s91e.log.

A execução controlada carrega os módulos compilados uma vez, sem recarga por alterações. O processo de cada suíte utiliza workerd via Miniflare, estado D1 próprio e porta escolhida pelo sistema. As verificações públicas compartilham uma instância de teste em 5294 separada da demonstração em 5293. O servidor verifica a API, o identificador de rastreamento e a estrutura da resposta antes de liberar a suíte. A fila de loopback mantém até 16 requisições ativas, com conexões persistentes de até 180 s ociosas. As 100 solicitações partem juntas, mas até 84 podem aguardar. O tempo medido inclui a fila. Não se demonstrou atendimento direto de 100 escritas paralelas pelo Worker. Nenhum mecanismo de fila foi implantado em produção.

Os arquivos JSONL correlacionam instância, início, prontidão, encerramento, operação, método, rota, horário Unix em ms, duração, status, tentativa, recuperação e ID de resposta quando disponível. Um erro pode constar como evento no servidor e como resposta no cliente. Contar uma vez por chamada. Status zero identifica transporte sem HTTP. A instrumentação Node não intercepta automaticamente o tráfego interno do navegador. As suítes de interface usam os próprios observadores. Não publicar os diretórios de teste ou bancos.

## Repetições e integridade

A–I usam uma tentativa por chamada. A repetição intencional do mesmo webhook testa idempotência. A primeira resposta também é a final nesses cenários. A interface de compras admite uma segunda tentativa de lista, detalhe e agrupamento após 600 ms em 503. A resposta 202 faz nova consulta de progresso após 850 ms. O cliente de auditoria do comprador permite até duas novas leituras em erro de servidor, incluindo PDF. Conferir as tentativas originais nos rastros. A fila não reenvia requisições.

Manter a mesma chave de criação em retomadas de reserva e pedido. Consultar o estado antes de repetir uma cobrança ambígua. Confirmação e conciliação verificam o vínculo da cobrança e o estado financeiro. Cancelamento depende do estado atual. Apuração usa o registro oficial único e publicação exige o resultado persistido. Não repetir automaticamente mutações após erro genérico. Em falhas permanentes, manter o erro visível e reconciliar o estado antes de nova ação.

A mede disponibilidade, B reservas distintas, C disputa pelo mesmo número, D notificações repetidas, E histórico e detalhe, F painel durante criação e confirmação, G congelamento de 100 mil com leituras concorrentes, H expiração e conciliação e I uso contínuo. As métricas excluem preparação, autenticação de apoio e criação das massas fora do cenário. I inclui novas sessões, navegação e pausas de nove segundos. As três sessões I rodam em paralelo com bancos independentes no mesmo computador. A–H rodam em sequência por rodada. CPU e RSS são do processo Node do ensaio, em milissegundos de CPU e memória residente ao fim do cenário. Não incluem todo o processo workerd. O teste verifica consistência SQLite, chaves estrangeiras, vínculos dos bilhetes e invariantes específicos de cada cenário.

## Origem dos dados e custo

Antes, o caminho verificado podia carregar o histórico completo e abrir contatos cifrados antes de limitar a lista. A referência reproduz uma consulta local com projeção e validação criptográfica de todos os contatos. A medição nova cobre HTTP, Worker e D1 local. São caminhos diferentes e amostras pontuais. Não representam duas versões completas da API sob carga idêntica. O delta de heap de referência varia com a coleta de lixo. RSS inclui o gerador e a referência. Não há medição isolada da economia em bytes do Worker.

A [migration 0009](drizzle/0009_history91.sql) mantém uma projeção indexada. EXPLAIN QUERY PLAN verifica o uso de history_verified para a navegação por chave em cada volume. A lista verificada preenchida com resultados usa cinco consultas de histórico, incluindo a verificação dos pendentes, agregados, página, metadados em lote e primeiro nome. Grupo acrescenta a identificação do sorteio e a busca dos números. Por dispositivo há uma consulta a menos. Esses números excluem autenticação, limites de uso, manutenção e migração. Não há consulta de rede por cartão. A ordenação usa data e código. A busca textual e os agregados ainda podem percorrer o conjunto autorizado. Mais detalhes em [Comprador](COMPRADOR.md).

## Roleta

As referências da Etapa 09 foram 61 FPS no Chromium desktop, 60 no móvel, 30 no WebKit desktop e 40 no móvel. Foram medidas cinco janelas consecutivas de pelo menos 700 ms por condição usando requestAnimationFrame. A tabela mostra a mediana das cinco taxas, a faixa observada, a mediana dos tempos médios de quadro e a mediana dos p95. São janelas de uma execução, não cinco dispositivos independentes. O caso móvel WebKit reproduz o resultado já registrado. O teste compara a mesma participação oficial.

A superfície estática é reaproveitada. A rotação usa transformação CSS, a formatação dos rótulos é antecipada e o texto muda apenas quando necessário. O pino tem isolamento de pintura e limite de reativação. O relógio, a seleção, a duração, os efeitos finais e o conjunto elegível permanecem separados dessas otimizações. Em repouso, o WebKit ultrapassou 30 FPS. O giro desktop segue perto de 30 FPS. Não foi comprovado limite fixo do motor nem ganho sustentado em aparelho físico. A variação pode incluir custo de composição, captura e outras suítes em execução.

## Infraestrutura e operação

Consultar [Infraestrutura](INFRAESTRUTURA.md) e [Checklist](CHECKLIST_PRODUCAO.md). Permanecem externos Asaas Sandbox, provedor oficial de OTP, hospedagem, domínio, regularização comercial e aprovação do intermediador. Não houve publicação, pagamento ou mensagem real. Os simuladores dependem da configuração local. A leitura dos artefatos de build procurou os valores longos conhecidos de .dev.vars sem imprimi-los. Essa verificação não substitui auditoria de segredos em implantação.

A revisão automática recusou gravar a nova demonstração na base persistente. A demonstração atual usa backup isolado em outputs/qa9-091. A base de origem já tinha resultado oficial de 80 mil em 29/12/2026 às 16h14 de Brasília. A cópia preservou esse registro, conferido integralmente antes e depois, e recebeu um novo sorteio fictício de 80 mil sem apuração. Os outros dois permaneceram intactos. Ver outputs/check91.log. Para reiniciar a cópia no PowerShell, usar `$env:SORTIVA_QA_DIR='qa9-091'` e depois `node scripts/demo-public.mjs` em um terminal dedicado. Antes de recompilar no Windows, encerrar instâncias que estejam usando dist.

## Arquivos da etapa

- Aplicação e interface em app/history.ts, app/orders.ts, app/api/pedidos/area/route.ts, app/meus-numeros/page.tsx, app/apuracao/disc.tsx e app/apuracao/show.css.
- Banco em db/numbered.ts, drizzle/0009_history91.sql, drizzle/meta/0009_snapshot.json, drizzle/meta/_journal.json e scripts/init-local.sql.
- Execução e testes em scripts/runtime91.mjs, scripts/trace9.mjs, scripts/stability91.mjs, scripts/history91.mjs, scripts/frames91.mjs, scripts/validate-all.mjs, scripts/audit-orders.mjs, scripts/audit-wheel.mjs, scripts/demo-public.mjs, scripts/draw-demo.mjs, scripts/audit-draw.mjs e scripts/draw-scale.mjs.
- Documentação em AUDITORIA_GERAL.md, CHECKLIST_PRODUCAO.md, INFRAESTRUTURA.md, COMPRADOR.md e ESTABILIZACAO.md. Utilitários locais e evidências em outputs.
