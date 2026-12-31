# Sortiva · checklist de produção

29/12/2026 · Escopo de homologação local. O critério de produção é mais amplo que a aprovação de um teste local. Evidências, versão e limitações em [AUDITORIA_GERAL.md](AUDITORIA_GERAL.md).

|Área|Estado|Evidência ou condição para liberar|
|---|---|---|
|Código|APROVADO|TypeScript, ESLint e build da revisão indicada.|
|Banco de dados|PENDENTE|Integridade local conferida. Verificar volumes e limites do D1 contratado.|
|Migrations|APROVADO|Instalação vazia, atualização, rollback e comparação local com inicialização.|
|Backup|PENDENTE|Existe cópia local testada. Configurar retenção, cifragem, controle de acesso e rotina independente.|
|Restauração|PENDENTE|Ensaio local realizado. Falta restauração de D1 remoto e segredos.|
|Autenticação|PENDENTE|Homologar credencial exclusiva de produção, rotação, revogação e cookies sobre HTTPS.|
|Autorização|PENDENTE|Operações testadas localmente. Confirmar fronteira de rede e atribuição individual de ações.|
|Privacidade|PENDENTE|Definir responsáveis, retenção, correção, exclusão e regras para cópias.|
|Segurança|PENDENTE|Conferir configuração final, monitoramento, segredos e dependências no destino.|
|Pedidos|PENDENTE|Validados em cenários locais. Repetir com provedor homologado.|
|Reservas|PENDENTE|Testes concorrentes locais. Validar carga, fila e manutenção no D1 remoto.|
|Pagamentos|BLOQUEADO|Falta homologação do Asaas Sandbox.|
|Webhooks|BLOQUEADO|Faltam endpoint HTTPS e notificações do Sandbox.|
|Conciliação|BLOQUEADO|Confirmar comportamento do intermediador e do agendamento remoto.|
|Área do comprador|PENDENTE|Histórico, isolamento e comprovantes locais. Dimensionar históricos extensos.|
|Recuperação de acesso|BLOQUEADO|Falta o provedor oficial de OTP.|
|Dashboard|PENDENTE|Comparação local com SQL. Validar dados e taxas do intermediador.|
|Relatórios|PENDENTE|Exportações locais. Medir memória e CPU no destino.|
|Sorteios|PENDENTE|Validar limites do Worker, procedimentos operacionais e regras comerciais.|
|Publicação de resultados|PENDENTE|Teste local. Conferir URL, privacidade e cache no destino.|
|Desempenho|PENDENTE|Sem medição remota de CPU, memória e latências sob carga.|
|Responsividade|PENDENTE|Emulação em três motores. Falta ensaio físico.|
|Acessibilidade|PENDENTE|Axe em cinco páginas e teclado parcial. Faltam leitores de tela, ampliação nativa e avaliação integral.|
|Hospedagem|BLOQUEADO|Validar infraestrutura e plano. Não houve implantação.|
|Domínio|BLOQUEADO|Definir e configurar.|
|HTTPS|NÃO VALIDADO|Sem certificado ou origem de produção.|
|Monitoramento|PENDENTE|Há rastreamento local. Definir alertas, responsáveis e retenção.|
|Processamento periódico|PENDENTE|Configurar Cron e verificar atraso, falhas e retomada na hospedagem.|
|Credenciais|BLOQUEADO|Provisionar segredos exclusivos por ambiente. Nenhuma credencial neste documento.|
|Documentação|APROVADO|Auditoria, checklist e procedimentos locais registrados.|
|Regularização comercial|BLOQUEADO|Regularizar a modalidade e obter aprovação do intermediador financeiro.|
|Cobranças e estornos reais nesta auditoria|NÃO APLICÁVEL|Expressamente fora do escopo.|

A modalidade paga deve continuar bloqueada em produção. Este documento não autoriza publicação nem operação comercial.
## Verificações adicionais após a Etapa 09.1

- [ ] Fazer backup, testar restauração e validar a migration 0009 em cópia de homologação. Comparar pedidos, projeção, destinatários pendentes e planos de consulta.
- [ ] Dimensionar o preenchimento dos registros antigos e acompanhar latência, volume de leituras, gravações e custo de índices.
- [ ] Medir em implantação controlada as operações de 100 mil números, incluindo consultas concorrentes, relatórios, imagens, PDFs e históricos. Os limites do proxy local não se aplicam ao serviço externo.
- [ ] Validar isolamento dos segredos, substituir credenciais locais, conferir bloqueio dos simuladores e manter venda paga desabilitada.
- [ ] Homologar Asaas Sandbox e provedor oficial de OTP. Confirmar hospedagem, agendamento, domínio, regularização comercial e aprovação do intermediador financeiro.
- [ ] Correlacionar erros de borda, aplicação e D1 por ID sem dados pessoais. Validar falha permanente e idempotência antes de habilitar tráfego.

Consultar [Estabilização](ESTABILIZACAO.md) e [Infraestrutura](INFRAESTRUTURA.md). A regressão local não autoriza lançamento comercial.

