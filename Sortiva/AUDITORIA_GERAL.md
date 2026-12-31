> Atualização de 31/12/2026. Consulte [Estabilização 09.1](ESTABILIZACAO.md) para o diagnóstico de HTTP 503, a paginação no D1, a regressão e os novos tempos de quadro. Os números abaixo pertencem à Etapa 09 e foram mantidos como referência histórica.

# Sortiva · auditoria geral da Etapa 09

29/12/2026 · Ambiente local em Windows · Node 24.15.0 · Revisão SHA-256 `18137e5cfa989cf520b06d94bc6e5faea75f73324974c52f4262cade52191a9e`.

**Regressão aprovada em homologação local, com ressalvas.** Há 11 achados, sendo zero críticos, um alto corrigido, nove médios e um baixo. Nove correções aplicadas e duas pendências médias (010 e 011). A verificação não demonstrou problema crítico ou alto ainda aberto nas jornadas exercitadas. O resultado não autoriza hospedagem ou operação comercial.

## Execução única

Em PowerShell na raiz use `npm.cmd run test:all` ou `npm run test:all` em terminal compatível. São necessários as dependências do projeto, a instalação de QA em outputs/qa (npm ci --prefix outputs/qa com o lockfile local), Chrome, navegadores do Playwright, credencial e segredo exclusivos da demonstração local e porta 5294 livre. A reconstrução de dist exige evitar manter outro Wrangler observando esse build durante os testes. Inicie a demonstração após o comando com `node scripts/demo-public.mjs`. A base pessoal de demonstração já está inicializada. O comando de QA cria outras bases e encerra seus servidores. Não execute scripts auxiliares isoladamente sem conferir a origem e o destino.

O comando compara a impressão dos arquivos de código, configurações e dependências declaradas antes e depois. A primeira tentativa detectou uma falha de nome acessível e foi interrompida após a confirmação. A tabela usa exclusivamente a execução integral posterior, código de saída 0, 807.839 ms. Nenhuma alteração de aplicação após a validação. Documentos e recursos de evidência foram produzidos separadamente.

|Conjunto|Aprovações|
|---|---:|
|Unitários e contratos|41|
|Segregação de ambiente e calendário|8|
|Página pública, gestos, disponibilidade, OTP e matriz visual adicional|23|
|Roleta tradicional e cadastro numerado|30|
|Reservas e checkout|27|
|Pix simulado e interface|30|
|Comprador e interface|48|
|Administração e benchmark de relatórios|33|
|Jornadas integradas|6|
|Apuração, escala, regras, migrations e restauração|54|
|Total|300|

Reprovadas 0, ignoradas 0. São 280 anteriores e 20 adicionais. TypeScript, ESLint e build passaram à parte. [Resumo da execução](outputs/qa9-1798570444346/summary.json) · [Eventos](outputs/qa9-1798570444346/events.jsonl) · [Carga](outputs/qa9-1798570444346/load.json) · [Integridade](outputs/qa9-1798570444346/integrity.json) · [Galeria com 255 capturas](outputs/galeria9.html) · [Vídeo](outputs/draw8/demonstracao.webm) · [PDF](outputs/draw8/apuracao.pdf). Vídeo, PDF e telas podem mostrar sorteios independentes.

### Ponta a ponta

1. Cadastro por API administrativa autenticada, seleção e checkout por navegador, Pix simulado, confirmação, comprovante, painel, encerramento, apuração, publicação, contemplado e PDF. A administração e a consulta de detalhes usam chamadas Playwright às APIs reais. A operação pelo painel também foi exercitada nas suítes administrativas separadas.
2. Prazo acelerado na base isolada, processamento e nova reserva por outra sessão. Não se aguardou o prazo comercial completo.
3. Segundo contexto com identidade fictícia, OTP local, recuperação dos números e logout.
4. Pagamento no simulador sem webhook inicial, disparo da rotina de manutenção e comparação de um único lançamento com o painel. Não se utilizou Cron remoto.
5. Sorteio por participantes, histórico, nova sessão e reprodução com confirmação do mesmo vencedor.

### Concorrência e 503

As linhas abaixo usam tentativas HTTP instrumentadas no cliente Node. Tempos em milissegundos até receber a resposta. Em amostras unitárias os percentis não estimam uma distribuição. O campo de erros inclui falhas recuperadas.

|Cenário|Tentativas|2xx|409 esperados|Falhas HTTP|Reenvios|Média|P95|P99|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|A · Disponibilidade|100|100|0|0|0|550|958|995|
|B · Reservas distintas|103|100|0|3|3|3260|6089|6353|
|C · Mesmo número|50|1|49|0|0|1700|2820|2820|
|D · Webhook repetido|100|100|0|0|0|891|1672|1733|
|E · Expiração e pagamento|2|2|0|0|0|62|77|77|
|F · Encerramento|1|1|0|0|0|45|45|45|
|G · Início da apuração|20|20|0|0|0|411|713|752|
|H · Manutenção com painel|1|1|0|0|0|76|76|76|
|I · Leituras no congelamento|5|5|0|0|0|3503|3863|3863|
|J · Recuperação pós-reinício|1|1|0|0|0|69|69|69|

A reserva concorrente usa seleção automática e confirma 100 números distintos. A disputa de 50 compradores resultou em uma reserva. Os 100 eventos repetidos geraram uma única venda. Pagamento tardio ficou em revisão, sem revenda indevida. Em F a confirmação concorrente foi simulada no banco. Em G vinte chamadas com duas sessões produziram uma referência. Em H a tabela mede manutenção. As duas consultas concorrentes do painel via Playwright passaram fora do cronômetro do fetch de Node. Em I são cinco leituras públicas, separadas da apuração pelo navegador. Em J mede-se a consulta após reinício com reserva pendente, sem medir uma requisição cortada no meio. Portanto há cobertura parcial das latências de F, H, I e J.

O teste de integridade complementar sobre 13 bases descartáveis da mesma execução passou em integrity_check e foreign_key_check. Nas tabelas aplicáveis não se encontraram pedidos e cobranças órfãos, reservas sem pedido, números, execuções ou eventos duplicados e divergência entre tamanho da lista congelada e total registrado. Não se inspecionaram registros reais.

## Registro de achados

Gravidade considera impacto potencial e condições necessárias. Não houve demonstração de acesso indevido, duplicação financeira ou mudança de resultado oficial. Pendências externas do checklist não entram na contagem de defeitos.

|ID SORTIVA-QA|Módulo e gravidade|Condição e passos|Esperado e observado|Causa e correção|Reteste e estado|
|---|---|---|---|---|---|
|001|Autenticação · Alta|Produção explicitamente selecionada, endereço de loopback e configuração local presente. Exercitar a política de seleção de credencial.|Produção deve rejeitar a configuração. O endereço local tinha prioridade sobre o ambiente.|A condição combinava endereço e estágio sem precedência. Produção explícita agora exige HTTPS, credencial própria e ausência da variável de teste. Um estágio desconhecido falha fechado. A modalidade numerada não é liberada por DEV quando há estágio explícito de produção.|auth.log, três recusas verificadas. Resolvido no código. Provisionamento remoto não validado.|
|002|Testes · Média|Rodar disponibilidade, preparação e recuperação com o servidor pessoal aberto.|Os testes devem usar somente massas próprias. Scripts apontavam para a base demonstrativa compartilhada.|Porta e diretório fixos. O comando central reserva a porta 5294 e injeta um diretório novo, distinto da demonstração em 5293.|init, public, availability e smoke. Resolvido para test:all. Não executar auxiliares avulsos contra a demonstração.|
|003|API · Média|Enviar JSON incompleto à rota administrativa.|Deveria retornar 400 controlado. A leitura podia lançar erro antes da validação.|Leitura sem tratamento. Validação da ação e do corpo antes de processar. O Worker devolve falhas 5xx genéricas com referência, sem stack ou SQL.|journey.log e verificações de rollback em orders.log. Resolvido.|
|004|Suporte · Média|Correlacionar uma resposta de falha com a chamada que a originou.|Faltava referência comum nas respostas e nos registros.|Adicionados X-Request-Id, Server-Timing, registro de erro ou lentidão e métricas de cliente. Cadastro de eventos de QA sem corpo de requisição.|journey.log e events.jsonl. Resolvido dentro do Worker. A causa histórica de cada 503 continua sem prova.|
|005|Acessibilidade · Média|Abrir a seleção pública e executar o axe com o botão de resumo visível.|O nome acessível deve incluir o texto visível. A descrição substituía a ação e o preço.|aria-label fixo. O primeiro ajuste ainda falhou. O botão usa o texto nativo com aria-description. Adicionado foco visível e redução de efeitos decorativos.|visual.log e public.json sem a violação; revisão com e sem seleção. Resolvido para o controle testado.|
|006|Consultas · Baixa|Ocultar a aba da tela inicial ou da administração de numerados e examinar os temporizadores.|Não iniciar consultas periódicas sem visibilidade. Os intervalos acionavam leituras mesmo em segundo plano.|Adicionada condição document.hidden nas duas telas. O retorno da roleta continua sincronizando o estado do servidor.|Inspeção das condições e retorno da aba na suíte wheel. Resolvido. Não foi quantificada a economia de tráfego.|
|007|Roleta convencional · Média|Encerrar uma rodada e reabrir o histórico como administrador.|O fluxo 05 exigia reproduzir a apresentação. Apenas o resultado estava disponível.|A lista histórica não era carregada para reprodução. A ação autenticada consulta somente sorteios finalizados e monta uma apresentação identificada com o vencedor existente. Não grava outra decisão.|wheel.log, reprodução e conferência do nome. Resolvido.|
|008|Checkout · Média|Validar a origem de uma operação de reserva.|A origem considera protocolo, host e porta. A verificação comparava apenas o host e podia lançar erro com uma origem inválida.|Usada igualdade com url.origin em conjunto com o cabeçalho e a política de origem existentes.|Revisão de código e jornadas do checkout. Falta ensaio específico de mudança de protocolo. Correção aplicada.|
|009|Renderização · Média|Abrir a roleta numerada em celular simulado e medir o giro.|O bitmap de 1.600 × 1.600 permanecia igual mesmo em disco visível com cerca de 335 px. Trabalho gráfico maior que o necessário.|Resolução inicial agora depende de largura e densidade, entre 640 e 1.600. A pintura usa a escala real. Mantidos ângulo, relógio, identificação e freio. Sem novo setState por quadro.|Ver métricas e limites de fluidez abaixo. A economia de pixels é verificável; o efeito em FPS depende do motor.|
|010|Histórico do comprador · Média|Consultar uma identidade com muitos pedidos.|A resposta deve ser paginada e o custo deve permanecer limitado. A resposta tem seis itens, mas a consulta lê todos os pedidos do escopo antes da verificação de destinatário.|Parte do filtro depende de dados protegidos. Pendência de desempenho para históricos extremos. Não antecipar LIMIT ao filtro de autorização pois isso produz páginas incorretas.|Isolamento e paginação funcional cobertos. Pendente dimensionamento e estratégia de índice por destinatário.|

|011|Estabilidade local · Média|Executar a bateria com Wrangler sob concorrência.|Esperadas respostas sem interrupções. Cinco 503 transitórios observados fora das falhas induzidas.|Em um webhook o corpo identificou reinício do Worker pelo proxy. Os demais casos são compatíveis com falha antes do handler. Causa individual não confirmada. Instrumentação adicionada, sem ampliar o reenvio de operações.|Integridade preservada e reenvios recuperados. Pendente eliminar a instabilidade e medir em hospedagem.|

Em B, três respostas sem X-Request-Id foram seguidas por sucesso na segunda tentativa. No teste de comprador houve um 503 text/plain em listagem. Em outra chamada do teste financeiro o proxy informou reinício durante a requisição. O código instalado em node_modules/wrangler/templates/startDevWorker/ProxyWorker.ts, linhas 182–225, prevê 503 para POST interrompido durante troca do Worker. Não há prova de que D1 ou congelamento sejam a causa desses cinco eventos. As cinco consultas públicas em paralelo ao congelamento tiveram sucesso, com até 3.863 ms. Os dois 503 JSON induzidos por rollback e tabela indisponível e os dois cenários de falha sintética de interface foram avaliados à parte. A rotina de checkout reutiliza a chave em falhas transitórias não JSON de reserva ou recuperação, com no máximo dois reenvios. Não repetir cegamente operações financeiras. Antes de hospedar, correlacionar logs do proxy, reinício e duração SQL com o ambiente de destino.

## Desempenho e interface

|Medição|Etapa 08|Etapa 09|
|---|---:|---:|
|Chromium móvel simulado, 100 mil|61 FPS|60 FPS|
|WebKit móvel simulado, 100 mil|38 FPS|40 FPS|
|Chromium desktop|60 FPS|61 FPS|
|WebKit desktop|27 FPS|30 FPS|
|D1 local, início de apuração|4.446 ms|4.237 ms|
|Preparo e tabela Chromium|1.943 ms|1.969 ms|
|Preparo e tabela WebKit|1.527 ms|1.497 ms|
|SQLite local, congelamento|1.700 ms|1.521 ms|
|SQLite local, início completo|2.548 ms|2.237 ms|
|RSS do benchmark Node|235 MiB|216 MiB|

Amostras curtas, sem controle de variação de carga. No WebKit móvel foi medida reprodução do resultado previamente registrado, com a mesma lista. Não há demonstração de 60 FPS estáveis nem de causalidade. Na simulação de 390 px e densidade 1 o Canvas passa de 1.600 para 640 px por lado, cerca de 9,77 para 1,56 MiB por superfície RGBA bruta. Isso é uma estimativa geométrica. Não mede buffers adicionais ou heap. Foram 15 elementos na área da roleta durante o giro. Os confetes só entram após a parada. A redução de movimento atenua efeitos, sem remover a trajetória principal.

O build contém 33 arquivos JavaScript no cliente, 651.166 bytes sem compressão no total, e 83 no servidor, 1.650.731 bytes. O total não corresponde à transferência inicial de uma página. Com 100 sorteios no benchmark administrativo, a visão geral levou 306 ms e 11 consultas, a tabela 113 ms e quatro, o CSV 464 ms e seis. Não foi possível medir CPU faturável, memória de isolate remoto ou dispositivos físicos.

A matriz pública adicional usou Chromium, WebKit e Firefox, com 320×568, 360×800, 390×844, 412×915, 430×932, 768×1024, 1024×768, 1366×768, 1440×900, 1920×1080, 2560×1440 e 844×390. Zoom CSS de 125%, 150% e 200% sem excesso horizontal na página examinada. Outras telas usam subconjuntos da matriz. As capturas inspecionadas incluem seleção, checkout, confirmação, painel, tabelas, histórico, identificação, resultado, preparação e roletas. A revisão visual foi amostral. O dashboard móvel requer rolagem longa. O axe no Chromium não apontou violações nas páginas inicial, login, acesso do comprador, sorteio público e 404. O teste de Tab não substitui percorrer todas as ações com leitores de tela.

## Arquitetura e escopo da revisão

O App Router usa React 19 e as APIs Next.js 16 por meio de [vinext sobre Vite](https://github.com/cloudflare/vinext). O ponto de entrada worker/index.ts delega as páginas ao handler e registra a rotina agendada. O banco D1 recebe SQL parametrizado. Drizzle mantém o esquema e as migrations. Não há evidência de implantação nesta etapa.

|Superfície|Regras conferidas|Evidência e ressalvas|
|---|---|---|
|/ e /admin, /api|Cadastro, sessão, autorização, encerramento, histórico, reprodução|O cookie administrativo é HttpOnly, SameSite Strict, escopo /api, Secure em HTTPS, prazo de oito horas. A sessão persistida é conferida no servidor, com logout e limitação de login. A operação utiliza uma conta compartilhada. O identificador do operador não individualiza pessoas.|
|/sorteio/[slug], /api/publico|Imagens, seleção, paginação, indisponibilidade, revisão|A disponibilidade é indicativa. O servidor verifica novamente a reserva. Imagens ficam na configuração persistida. A checagem de formato não substitui decodificação completa de arquivos.|
|/api/pedidos, /api/asaas|Sessão do dispositivo, idempotência, reserva, Pix e conciliação|A notificação não basta para aprovar pagamento. Valor, vínculo e estado do provedor precisam ser conferidos. Divergências permanecem em revisão. Contratos e simuladores locais não comprovam integração externa.|
|/meus-numeros, /api/pedidos/area|Recuperação, histórico, números, PDF|Consulta por sessão ou identidade protegida, conferência de destinatário antes de agrupar, filtrar e paginar. A lista retorna seis por página. O Worker ainda lê o histórico da identidade antes de paginar.|
|Dashboard e relatórios|Pagamentos, vendas, conversão, filtros, devoluções e exportação|A coorte usa criação. Receita usa confirmação. Devoluções entram no período próprio. Líquido equivale a bruto menos taxas e devoluções. Se faltarem taxas, o valor é provisório. Ticket médio usa pagamentos confirmados e conversão usa pedidos da coorte. Testes cobrem meia-noite, dezembro/janeiro e fevereiro bissexto. O fuso aceito é São Paulo. O cálculo por UTC−3 não cobre todo o horário de verão histórico.|
|/apuracao e /sorteio/[slug]/resultado|Elegibilidade, seleção, persistência, publicação e PDF|Conjunto congelado e decisão únicos. A reprodução não registra outra decisão. A trajetória administrativa pode antecipar o destino nos últimos 1,8 s. Não há auditoria independente da aleatoriedade.|
|Organização|Componentes, scripts e dependências|admin-shell.tsx, page.tsx e storefront.tsx concentram estado e apresentação. Cadastro, pagamentos, identidade e apuração já possuem módulos de domínio. Evitou-se reestruturação ampla. Não se comprovou que dependências dos componentes fornecidos pelo template possam ser removidas sem efeito. Não foi feita certificação de ausência de código morto.|

## Backup, atualização e recuperação

1. Antes de atualizar, suspenda novas escritas e a manutenção do ambiente escolhido. Registre revisão, última migration e hora UTC. Confirme a identidade da base. Não use a demonstração para ensaiar uma restauração oficial.
2. Para SQLite local use DatabaseSync com origem em modo somente leitura e a API backup de node:sqlite para um arquivo novo. Não copie isoladamente o arquivo principal de uma base com WAL ativo. Veja scripts/restore9.mjs. A cópia inclui pedidos, imagens persistidas no cadastro, financeiro e apurações. Guarde chaves de recuperação separadamente em cofre controlado. Sem as chaves os contatos cifrados não podem ser recuperados.
3. Guarde cópias cifradas com acesso restrito em local independente, rotacione segundo política aprovada e teste antes de descartar versões antigas. Proposta para aprovação operacional: cópia diária e antes de cada migration, teste mensal em ambiente isolado. Responsável, prazo de retenção, perda máxima de dados e prazo de recuperação ainda precisam ser definidos.
4. Para D1, planeje [exportação SQL por Wrangler](https://developers.cloudflare.com/d1/best-practices/import-export-data/) e registre o marcador de [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/). A janela documentada é de 7 dias no plano gratuito e 30 no pago. Não houve comando remoto. Teste a importação em outro banco sem conectar provedores nem tarefas agendadas. Valide triggers e views também. Não execute restauração destrutiva no banco de origem.
5. Aplique migrations em ordem. Se interrompida, mantenha as escritas suspensas, verifique o journal e o esquema efetivo e reverta a transação incompleta ou restaure em outro destino. Reaplique apenas etapas ausentes. Não remova manualmente lançamentos ou resultados.
6. Exija integrity_check igual a ok, foreign_key_check vazio, mesma estrutura, contagens e resumos dos dados ordenados. Confira em particular valor, pagamento, reserva, cobrança, eventos, composição congelada, resultado e publicação. Após uma recuperação real, concilie eventos posteriores ao backup antes de reabrir. Não faça novas cobranças ou apurações para preencher lacunas.

O ensaio local usa nove migrations numa base vazia e compara tabelas e colunas com init-local.sql. Simula interrupção da última migration em transação e confirma preservação do registro anterior. Em outro banco com dados fictícios o teste cria uma cópia e restaura em arquivo distinto, comparando SHA-256 das linhas serializadas e ordenadas em cada tabela. O teste não certifica o serviço remoto nem recuperabilidade de segredos externos.

## Infraestrutura e limites

- [Workers](https://developers.cloudflare.com/workers/platform/limits/) documenta 128 MB por isolate. Para HTTP, CPU de 10 ms no plano gratuito e padrão de 30 s no pago, configurável até 5 min. Tempo de parede local não mede CPU faturável. O RSS de Node inclui banco local, massa e runtime. Não representa memória do Worker nem do navegador.
- [D1](https://developers.cloudflare.com/d1/platform/limits/) limita uma linha a 2 MB, o SQL a 100 KB, cada consulta a 100 parâmetros vinculados e 30 s. Há limite de 1.000 consultas por invocação no gratuito e 10.000 por padrão no pago. O processamento serial por banco pode formar fila. Capa e quatro fotos de até 220 mil caracteres cada deixam margem por configuração, mas aumentam armazenamento e leitura. Testar o volume acumulado e o limite da conta antes de hospedar.
- Com 100 mil entradas o resumo utiliza 40 leituras de 2.500 registros. O congelamento permanece atômico em SQL. Não fracionar o conjunto oficial sem protocolo de conclusão e recuperação. Testar limites remotos, geração de PDFs, exportações, filas de conciliação e custo de escrita com dados sintéticos antes de liberar. O disco renderiza só 24 faixas neste volume.
- O [agendamento](https://developers.cloudflare.com/workers/configuration/cron-triggers/) requer configuração explícita e monitoramento. O Worker só executa manutenção na homologação. O temporizador local não prova execução no provedor. A conciliação limita cada rodada a cinco controles, dois eventos sem correspondência e três eventos pendentes. Acompanhar atrasos, retenção de reservas e revisões.
- Verificar [compatibilidade Node](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) para a data configurada no artefato gerado. Scripts de QA usam processos, arquivos e node:sqlite fora do Worker. Não empacotar testes, bases, relatórios privados, .dev.vars nem diretórios outputs como arquivos públicos.

## Privacidade e suporte

Registre apenas horário, referência técnica, operação, duração, código HTTP e tentativa. O Worker emite X-Request-Id e Server-Timing nas respostas de API que passam pelo handler. Respostas lentas e erros recebem registro operacional. Uma falha anterior à execução do Worker pode não trazer identificador. Não registrar corpo, cookie, OTP, contato, credencial ou payload financeiro. Restrinja acesso a relatórios e evidências, inclusive PDFs e imagens.

Para solicitação de acesso ou correção, valide o titular pelo canal aprovado, registre protocolo e finalidade, consulte apenas os registros autorizados e corrija o cadastro vigente com trilha de auditoria. Não substitua a identidade histórica de pedidos pagos ou do conjunto congelado. Para exclusão, revogue sessões, avalie obrigações de retenção com o responsável pela privacidade, execute anonimização apenas quando autorizada e propague a decisão para cópias restauradas. Defina prazos por categoria, descarte de logs e tratamento de backups antes da operação. Estas orientações não equivalem a certificação jurídica.


## Arquivos e decisão

- Aplicação modificada — app/admin-session.ts, app/public-data.ts, app/api/route.ts, app/api/pedidos/route.ts, worker/index.ts, app/page.tsx, app/numbered-panel.tsx, app/wheel.tsx, app/apuracao/disc.tsx, app/storefront.tsx e app/globals.css. Novas páginas app/error.tsx e app/not-found.tsx.
- Execução e testes — package.json, scripts/validate-all.mjs, scripts/{auth9,calendar9,journey9,restore9,visual9,trace9,smoke9}.mjs, scripts/audit-{public,touch,availability,wheel,orders,pix,draw}.mjs, scripts/{demo-public,buyer-demo,draw-bench,draw-scale}.mjs. Apoio local em outputs/qa, outputs/smoke6.mjs, outputs/gallery9.mjs e outputs/integrity9.mjs. Sem migration nova.
- [Checklist de produção](CHECKLIST_PRODUCAO.md). Demonstração assistida e homologação local disponíveis com ressalvas. Homologação externa bloqueada por Asaas Sandbox, provedor oficial de OTP e infraestrutura. Implantação técnica pendente de validação da hospedagem, domínio, HTTPS, monitoramento e restauração externa. Operação comercial bloqueada por regularização e aprovação do intermediador financeiro.
- As três demonstrações em 5293 permanecem encerradas para vendas e sem apuração iniciada. A Etapa 10 não foi iniciada.
