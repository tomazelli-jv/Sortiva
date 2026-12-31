# Migração da distribuição Sortiva para Hostinger

## Resultado em 31/12/2026

O ZIP foi construído separadamente do servidor local. A pasta de trabalho original continua usando a implementação Cloudflare. Não foram alterados o banco da hospedagem, domínio, credenciais do painel ou ambiente original de demonstração. A instalação na Hostinger não foi executada. O [manual](HOSTINGER.md) descreve as etapas e as variáveis.

## Arquitetura entregue

- Next.js 16.3.4 e React 19.2.6 em Node 22. O pacote não depende de Workers, cloudflare:workers, D1, Wrangler, vinext, Vite, Miniflare ou bindings de preview. O manifesto mantém bibliotecas de interface, QR, PDF, exportação, mysql2, Drizzle e ferramentas de tipos. As APIs passam por server/respond.ts para controle de origem, HTTPS, identificação de requisição e resposta sanitizada.
- server/database.ts cria um pool mysql2 com até cinco conexões por processo. O acesso Drizzle usa o cliente MySQL do mesmo pool. O esquema de produção é mantido em SQL explícito, sem executar drizzle-kit SQLite. As consultas existentes conservam uma interface de preparação e lotes. O adaptador converte as convenções usadas de parâmetros, JSON, agregação condicional, datas e conflitos. Não é um conversor geral de SQL. Revisar qualquer consulta nova no MariaDB.
- Lotes transacionais usam uma conexão até commit ou rollback. Escritas da aplicação e do Cron compartilham um bloqueio nominal por banco, liberado ao finalizar. É uma decisão conservadora de concorrência. Pode reduzir vazão sob carga e depende da disponibilidade de GET_LOCK e RELEASE_LOCK no servidor. Clientes SQL externos não participam desse bloqueio. As chaves de unicidade, FKs, verificações de estado e gatilhos complementam a proteção.
- database.sql cria 27 tabelas, 28 índices explícitos, 5 views e 43 gatilhos. A tabela pix_mock não foi levada para a distribuição. Valores monetários continuam em centavos e timestamps permanecem em milissegundos em BIGINT. Texto usa utf8mb4 com comparação binária. JSON_TABLE, JSON_VALUE, verificações JSON, SIGNAL, chaves únicas, índices e operações transacionais substituem mecanismos SQLite. As views usam SQL SECURITY INVOKER. O arquivo não contém massa inicial, nome de banco, senhas ou usuários.
- Reservas conferem preço, quantidade, regulamento, estado, limites e disponibilidade. A chave composta do número impede dupla atribuição. A confirmação verifica referência e estado. O resultado tem execução única por sorteio, registro imutável, participação vinculada, compromisso e seleção criptográfica do servidor. O banco ativo não recebe os registros do laboratório.
- Autenticação administrativa por chave de produção, sessão no banco e cookie seguro. O atalho da Marina, a leitura de OTP simulado e o provedor Pix fictício ficaram de fora. A prévia existente da roleta usa rótulos numéricos em vez de nomes fictícios. O servidor descarta identificação de cliente fornecida diretamente por cabeçalho. Sem integração com IP confiável da borda, os limites que antes dependiam de cf-connecting-ip usam um agrupamento compartilhado. Isso pode afetar usuários simultâneos.
- maintenance.mjs substitui o agendamento do Worker para expiração e limpeza. Pix externo segue bloqueado, sem conciliação externa agendada. A operação numerada continua indisponível no estágio de produção. A aplicação não libera recursos comerciais mudando as variáveis de um simulador. A homologação futura precisa de uma versão específica, provedor OTP, autorização financeira e regularização.

## Validação econômica

Ensaio em Windows, Node 22.24.0 e servidor MariaDB 12.3.4 local, vinculado ao loopback. Pacote de banco do fabricante com checksum SHA-256 conferido. Base descartável nova. A suíte de 334 verificações não foi usada.

|Verificação solicitada|Resultado observado|
|---|---|
|Compilação|Next.js compilou, verificou TypeScript e gerou a aplicação.|
|Inicialização|next start respondeu na porta local de teste.|
|Conexão|Cliente mysql2 leu a versão do MariaDB.|
|Schema|Importação das instruções com delimitadores em banco vazio, 32 tabelas e views somadas e 43 gatilhos. A interface phpMyAdmin remota não foi testada.|
|Login|API confirmou a chave temporária, Set-Cookie com HttpOnly e Secure e retomada da sessão. HTTPS representado pelo protocolo encaminhado no teste local.|
|Cadastro|Criação e listagem da modalidade comum pela API e cadastro numerado pela função de negócio no laboratório.|
|Concorrência|Duas sessões pediram o mesmo par de números. Um sucesso e um conflito 409, um único pedido e dois bilhetes.|
|Pix simulado|Provedor em memória externo ao pacote. O mesmo evento foi enviado duas vezes. Um evento persistido e pedido pago.|
|Resultado|Apuração numerada no laboratório, fechamento do pool e nova solicitação após reconectar. Mesma referência, número e compromisso, com um único resultado oficial.|
|Cron|Execução local única concluída sem contato externo.|

Os fluxos numerados foram validados por chamada das funções de negócio com banco real descartável, sem abrir rotas comerciais. Esses testes não certificam todas as consultas de relatórios, dispositivos, imagens máximas, 100 mil participações, limites do Business, entrega de OTP, webhooks externos, HTTPS real ou Cron no hPanel. Conferir em implantação controlada. Não foram enviadas mensagens, cobrados valores ou contratados serviços.

O arquivo de distribuição contém 63 arquivos verificados após descompactação em memória. SHA-256 do ZIP:
`331261c56fde9efdd095b2bd4001b053c00ebd08fd91cfc38b38b64bad39267b`
