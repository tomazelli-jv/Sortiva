# Sortiva • Hostinger Business

Pacote de 31/12/2026. Destino informado pelo proprietário: Web Business com backend Node 22, SSH, Cron e banco vazio MariaDB 12.3.4-log com permissões de gatilhos e views. Validado localmente em Node 22.24.0, Next.js 16.3.4 e MariaDB 12.3.4. Nenhuma operação foi feita no servidor remoto.

**Alcance** — A modalidade comum, a sessão administrativa e a persistência SQL estão preparadas para instalação controlada. O modo de produção mantém bloqueados sorteios numerados comerciais, checkout, apuração numerada, Pix e OTP. Não existe senha padrão. Não publicar a modalidade paga com esta versão. A homologação real do provedor, OTP e autorização comercial continuam pendentes.

## Arquivos

|Arquivo|Destino|
|---|---|
|sortiva-hostinger.zip|Enviar sozinho ao assistente Web app. Contém código-fonte Node, recursos, dependências declaradas, lockfile e maintenance.mjs.|
|database.sql|Importar uma vez no phpMyAdmin em banco vazio. Nunca colocar no diretório do site.|
|.env.example|Consultar localmente. Preencher os valores no painel, sem compartilhar ou versionar segredos.|
|admin-local.ps1|Executar somente na máquina do administrador para obter o hash da senha.|
|MIGRACAO.md|Consultar a validação, arquitetura e limites.|

O ambiente de demonstração permanece na pasta original. Não utilizar os scripts npm da raiz para iniciar a versão da Hostinger. Para editar esta distribuição, extrair o ZIP em uma pasta separada, sem misturar com o projeto original.

## 1. Banco já existente

1. No hPanel, abrir Sites → Gerenciar site → Bancos de dados. Identificar a base pelo nome completo, com o prefixo da conta. Não criar outra se a sua já estiver disponível. Ver [orientações de vínculo da Hostinger](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/).
2. Abrir phpMyAdmin e selecionar a base na coluna lateral. Confirmar que está vazia. Se aparecer algum objeto, interromper e exportar uma cópia para análise. A estrutura requer criação de tabelas, índices, FKs, views e gatilhos. Confirmar [permissões](https://www.hostinger.com/support/4564363-how-to-change-permissions-for-a-database-user-in-hostinger/).
3. Clicar em Importar, escolher database.sql, formato SQL, UTF-8, delimitador padrão e executar. Não colar partes isoladas do arquivo. O arquivo usa DELIMITER para os gatilhos, não cria usuários, não contém CREATE DATABASE, DROP ou cadastros iniciais. Consultar [importação no phpMyAdmin](https://www.hostinger.com/br/support/1884149-como-importar-um-banco-de-dados-com-o-phpmyadmin-no-hostinger/).
4. Esperar 27 tabelas InnoDB, 5 views e 43 gatilhos. Conferir na aba SQL em uma sessão com a base selecionada.

```sql
SELECT VERSION(), DATABASE();
SELECT TABLE_TYPE, COUNT(*) FROM information_schema.TABLES
 WHERE TABLE_SCHEMA=DATABASE() GROUP BY TABLE_TYPE;
SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE();
SELECT COUNT(*) FROM draws;
SELECT COUNT(*) FROM numbered_orders;
```

As duas últimas consultas devem retornar zero antes do uso. Se houver erro no meio do DDL, não repetir a importação sobre a estrutura parcial. Registrar a instrução e o erro sem credenciais. O pacote não transfere vendas nem resultados da demonstração.

## 2. Primeiro acesso e variáveis

Antes de publicar, gerar uma senha longa exclusiva com um gerenciador de senhas e guardar a senha original. No Windows, abrir o PowerShell na pasta deploy-hostinger e executar:

```powershell
.\admin-local.ps1
```

O script solicita a senha sem eco. Copiar apenas o valor após o sinal de igualdade para ADMIN_PRODUCTION_SHA256. A autenticação existente compara o SHA-256 hexadecimal da senha em UTF-8. Não há tabela de usuários com credencial pré-cadastrada. Tratar o hash como segredo. Não usar a senha da demonstração. Para trocar, gerar outro hash, alterar a variável e reimplantar. As sessões anteriores perdem validade.

No formulário da Web app, abrir Environment variables. Depois da primeira implantação, usar [edição de variáveis no painel](https://www.hostinger.com/support/how-to-edit-or-add-environment-variables-after-deployment/). Uma variável por campo. Não digitar os valores no chat, no Git ou no ZIP.

|Chave|Valor|
|---|---|
|NODE_ENV|production no runtime. Garantir instalação de devDependencies durante o build.|
|SORTIVA_STAGE|production|
|APP_URL|Origem externa exata, por exemplo https://sorteios.seudominio.com.br, sem caminho ou barra final. Atualizar ao sair do domínio temporário.|
|DB_HOST e DB_PORT|Copiar do painel de conexão do aplicativo. Para o banco do próprio plano, a documentação indica 127.0.0.1 e 3306. Usar o que estiver no painel.|
|DB_NAME e DB_USER|Nomes completos com os prefixos de hospedagem.|
|DB_PASSWORD|Senha do usuário SQL, somente no campo privado da aplicação. Não incluir aspas ou codificação de URL no valor do painel.|
|ADMIN_PRODUCTION_SHA256|Os 64 caracteres hexadecimais produzidos pelo script.|
|CHECKOUT_SECRET|Gerar 32 bytes aleatórios em formato hexadecimal em gerenciador seguro e guardar backup privado. Não reutilizar nem rotacionar sem plano de migração dos dados cifrados.|

A aplicação lê os cinco campos DB_* separadamente. Uma DATABASE_URL adicionada pelo painel não os substitui. Para banco fora do loopback, o cliente exige TLS com validação de certificado. Não expor a porta do banco à internet. Não configurar ADMIN_SHA256, LOCAL_PIX, chaves Asaas, OTP de teste, simuladores ou NEXT_PUBLIC_ para segredos. Deixar os campos opcionais vazios ausentes do painel. A porta HTTP é definida pela plataforma.

## 3. Publicar somente quando autorizado

1. Abrir Sites → Adicionar site → novo site → Web app e optar por upload de arquivos. Se a aplicação já existir, usar uma nova implantação nessa aplicação. Escolher o domínio e o ambiente corretos. [Guia oficial de Node.js](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/).
2. Enviar sortiva-hostinger.zip sem outra pasta externa. Selecionar Next.js com backend, Node 22.x, npm e a raiz onde está package.json. Não usar publicação estática nem extrair em public_html.
3. A plataforma instala as dependências. Em campo configurável, usar npm ci --include=dev para disponibilizar o TypeScript durante a compilação. Configurar npm run build e npm start. Esses scripts executam next build --webpack e next start. Usar o preset Next.js, sem servidor Wrangler. Não informar um arquivo estático de entrada. Conferir as variáveis e a associação da base existente antes de liberar tráfego.
4. Consultar logs de instalação e inicialização. No Business, não presumir que o SSH permite executar npm. Para reproduzir fora do painel, em diretório extraído com Node 22.24.0 e variáveis privadas carregadas, executar os mesmos três comandos. Não copiar node_modules entre máquinas.
5. No painel de domínios, associar o domínio ao site, copiar os registros DNS indicados pela Hostinger sem remover os registros de e-mail e aguardar a propagação. Ativar o certificado em Segurança → SSL e forçar HTTPS. Definir uma única origem canônica, redirecionar a variante www, se utilizada, e atualizar APP_URL. O proxy precisa repassar o protocolo HTTPS e impedir acesso direto ao processo Node.
6. Verificar /api, abrir /admin em HTTPS, usar a senha original e conferir login, sessão e logout. A área numerada comercial não aparece em produção. Se uma chamada retornar 403, conferir primeiro o domínio, o protocolo encaminhado, a origem do navegador e a ausência de ADMIN_SHA256.

## 4. Processamento periódico

Na Web app, abrir Avançado → Cron Jobs. Usar o executável Node 22 sugerido pelo painel. O Cron não herda automaticamente o ambiente da aplicação. Substituir os caminhos de exemplo pelos que o site exibir e verificar a localização do arquivo na versão ativa via SSH. Não duplicar o binário se o painel já o preencher.

```sh
/opt/alt/alt-nodejs22/root/bin/node --env-file=/home/USUARIO/domains/DOMINIO/hbuilds/config/.env /home/USUARIO/domains/DOMINIO/hbuilds/current/nodejs/maintenance.mjs
```

Sugestão inicial de agendamento em UTC: a cada cinco minutos, se disponível. A rotina executa uma vez e termina. Ela trata sessões, códigos antigos, limites de uso, expiração e anonimização. Reservas com cobrança pendente de conciliação são protegidas. Não executa cobrança nem confirmação externa. Conferir a mensagem de conclusão no histórico do Cron. O bloqueio nominal do MariaDB evita sobreposição com gravações. Não agendar o script de demonstração ou chamar /api/pedidos com segredos na URL. A Hostinger documenta limite de 30 minutos por tarefa e de 120 segundos por requisição Web. Ver [Cron de Node.js](https://www.hostinger.com/support/how-to-run-cron-jobs-for-node-js-websites-at-hostinger/) e [limites do plano](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/).

## 5. Persistência e atualização

As imagens existentes permanecem no JSON em coluna LONGTEXT no MariaDB. Não dependem do sistema de arquivos temporário. Incluir a base nos backups. Validar limite de upload do proxy e max_allowed_packet antes de liberar a modalidade numerada.

Para atualizar, guardar o ZIP anterior e exportar a base. Testar restauração em cópia, conferir mudanças de esquema e aplicar somente migrations incrementais previstas. Nunca reimportar database.sql como atualização. Reimplantar o novo ZIP, verificar ambiente, HTTPS, login, registros e caminho current do Cron. Se necessário, reverter a versão de código pelo painel apenas se a estrutura for compatível. Não restaurar sobre pedidos recentes sem conciliar os dados.
