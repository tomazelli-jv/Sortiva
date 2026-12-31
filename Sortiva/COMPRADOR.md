# Meus números — acesso e operação

## Testar no computador local

Use Node 24 no diretório do Sortiva. No primeiro uso prepare os segredos administrativos e CHECKOUT_SECRET de acordo com INFRAESTRUTURA.md. O segredo de checkout é o mesmo usado para cifrar os contatos anteriores. Não o substitua sem migração.

1. Com o servidor de demonstração parado, rode `npm run build`.
2. Em base nova, rode `node scripts/demo-public.mjs --init`. Em base local já existente criada pelo inicializador, reaplique o esquema incremental com `node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config wrangler.local.json --persist-to outputs/public-demo/state --file scripts/init-local.sql`. O arquivo usa estruturas idempotentes. Para bases gerenciadas por Drizzle aplique a sequência até 0006_buyer.sql, sem misturar os dois procedimentos.
3. Rode `node scripts/demo-public.mjs` e, em outro terminal, `node scripts/preparar-comprador.mjs`. A preparação opera exclusivamente no sorteio isolated-demo, em outputs/public-demo/state. Ela usa a API de reservas e o Pix local. Pode ser repetida para oferecer um novo pedido pendente quando o anterior vencer. Não renova nem reabre cobranças existentes.
4. Acesse [Meus números](http://127.0.0.1:5293/meus-numeros). Se já estiver vendo pedidos de checkout, escolha **Recuperar outras compras**. Para testar outro dispositivo use uma janela privativa.
5. Informe Marina Exemplo, CPF sintético 100.000.001-08 e WhatsApp de teste (11) 90000-0001. Apenas CPF e telefone são solicitados. Clique em **Receber código** e execute `node scripts/consultar-otp.mjs`. Digite ou cole os seis dígitos. O terminal mostra somente o código válido mais recente da demonstração. Use um computador de confiança. Nunca compartilhe o código.
6. Os dados iniciais incluem dois pagamentos confirmados, um cancelamento, uma expiração, um pagamento em análise por divergência e uma reserva temporária. A reserva dura dez minutos por padrão. Visualize os comprovantes e compare o total consolidado dos dois pedidos pagos. O simulador não movimenta dinheiro.

## Autenticação e privacidade

A página /meus-numeros carrega sem dados pessoais no HTML. O navegador usa POST em /api/pedidos/area, sob o escopo do cookie de checkout. A resposta privada e o PDF usam Cache-Control private, no-store. CPF, telefone e código nunca são enviados na URL. A API exige o cabeçalho X-Sortiva do cliente, verifica a origem e rejeita requisições entre sites. A autenticação administrativa permanece independente.

O cookie sortiva_order é HttpOnly, SameSite Strict e Secure em HTTPS. Há validade máxima de 30 dias e controle de revogação no servidor. Uma sessão antiga é reconhecida pelo hash já vinculado aos pedidos. Sem confirmação por código, a sessão consulta exclusivamente esse conjunto. O cookie sortiva_verified vale até 12 horas, limitado pela validade do dispositivo. Ele é vinculado ao dispositivo e a uma identidade verificada. A nova confirmação substitui a identificação anterior. Não há renovação silenciosa. Após expirar, solicite outro código. Sair revoga as sessões desse dispositivo e as solicitações pendentes, inclusive para o checkout. A revogação não cancela reservas.

A identidade é verificada pela combinação do HMAC do CPF com o HMAC do telefone normalizado. A comparação do contato usa descriptografia AES-GCM apenas no servidor. O telefone precisa corresponder ao pedido individual, inclusive se outra pessoa tiver usado o mesmo CPF em um checkout. Um cliente pode verificar um telefone sem compras e ver uma lista vazia. O controle de um telefone não comprova a titularidade civil do CPF. Contatos apagados pela política de retenção anterior não podem ser recuperados por telefone. Os registros sintéticos antigos sem ficha de comprador não são vinculados por adivinhação.

A solicitação de código não consulta o histórico de compras. O código é gerado por Web Crypto com amostragem sem viés. A prova HMAC vincula os seis dígitos à solicitação, ao par CPF/telefone e ao dispositivo. Reenvios substituem a solicitação após 60 segundos. Cada solicitação permite cinco tentativas. O banco aplica o consumo e a emissão de sessão na mesma transação por gatilho. Há limites por origem, sessão, CPF e telefone. A manutenção exclui desafios vencidos há mais de um dia e o histórico de acesso com mais de 30 dias. Os registros de revogação são preservados para rejeitar cópias antigas dos cookies. Não há armazenamento de OTP em texto puro no banco. A cópia de teste cifrada é apagada no consumo ou bloqueio.

## Configuração das notificações

O script de demonstração configura OTP_PROVIDER=demo, LOCAL_PIX=isolated-demo e SORTIVA_STAGE=homologacao. O adaptador exige também hostname de loopback. OTP_TTL_SECONDS é opcional, com padrão 300 e limites de 60 a 600. A demonstração usa somente dados fictícios. Não há envio de mensagens. A ferramenta de terminal usa apenas o caminho fixo da base de demonstração e o segredo de desenvolvimento. Não habilite esse fluxo em hospedagem pública.

Para outro dispositivo fora da demonstração será necessário contratar e configurar uma API oficial de WhatsApp. Implemente o contrato Messenger com credenciais privadas, confirmação de entrega, tratamento de falhas e uma fila protegida. A integração futura deve despachar apenas solicitações aceitas no banco, sem registrar o código. E-mail transacional exige endereço previamente verificado e vinculado à identidade. SMS depende de provedor separado. Nenhum desses canais está ativo. A homologação externa do Asaas também continua pendente.

## Limites e validação

A API filtra e pagina no banco. Consulte abaixo os limites de cada visão. A emissão do PDF exige pagamento confirmado e lê os dados do pedido no servidor. O comprovante é um documento de teste. Resultados aparecem somente após a publicação do número vencedor pelo fluxo já existente. Sem uma identificação pública autorizada, o nome do vencedor fica oculto.

Após o build, rode `node --import tsx scripts/audit-orders.mjs --pix --buyer` e `node --import tsx scripts/audit-orders.mjs --pix --buyer --visual`. Os testes criam estados temporários separados. A suíte visual usa Chrome e WebKit com Playwright em outputs/qa. Os relatórios, o PDF e as capturas ficam em outputs/orders-*. Use também npm run typecheck, npm run lint e os testes das etapas anteriores. Não publique as pastas de estado ou arquivos de segredos.
## Histórico na Etapa 09.1

A migration incremental [0009](drizzle/0009_history91.sql) acrescenta buyer_history, índices por dispositivo e por par verificado e gatilhos de sincronização. A tabela armazena identificadores protegidos e chaves de ordenação. Cada gravação passa a manter a projeção e os dois índices. A autorização é reavaliada em cada consulta, inclusive com cursor e código de pedido. O cursor não concede acesso.

Novos pedidos recebem o HMAC do telefone na transação. Em compras anteriores à migration, a primeira sessão verificada preenche lotes de até 40 contatos cifrados, com atualização condicional. A API pode responder 202 durante essa preparação. Um comprador com 50 mil contatos antigos pode precisar de 1.250 lotes. O benchmark usa a projeção preenchida. Antes de migrar grandes bases, planejar o preenchimento controlado e monitorar os pendentes.

A lista usa seis cartões e o agrupamento até doze pedidos. Data de criação e código único desempatarão a ordenação em ambos os sentidos. Avançar a partir da última chave evita repetir itens por uma compra mais recente. Voltar ao início atualiza a lista. Não há snapshot entre requisições. Alterações de estado podem modificar os filtros e totais. Sem cursor, o acesso direto por página usa deslocamento.

Os indicadores usam agregados SQL do conjunto autorizado. A consulta dos cartões busca metadados apenas dos sorteios presentes na página. Detalhes e comprovantes são solicitados ao abrir. O grupo consulta blocos de 24 ou 120 números em ordem numérica e a interface preserva zeros à esquerda. O detalhe individual ainda recebe os números daquele pedido e pagina a exibição. Copiar tudo pode materializar o grupo inteiro e exige atenção em volumes extremos. Ver [medições](ESTABILIZACAO.md).

