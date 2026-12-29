# Sortiva

Código do site publicado, organizado para desenvolvimento local com React, TypeScript, Vinext, Vite e Cloudflare D1. A versão de origem é b16d469. A cópia inclui formatação do código, tarefas do VS Code e preparação do banco local.

## Primeira execução no Windows

1. Instale o Node.js 24 com npm e reinicie o editor.
2. Extraia o ZIP em uma pasta gravável, por exemplo C:\Projetos. No VS Code ou Visual Studio, use **Arquivo > Abrir Pasta** e selecione a pasta Sortiva que contém package.json. Não é um projeto .NET e não requer arquivo .sln.
3. Abra o terminal integrado na pasta do projeto. Execute um comando por vez.

```powershell
npm.cmd run setup
npm.cmd run dev
```

O primeiro comando baixa as dependências e prepara a tabela local sem apagar os sorteios existentes. O segundo abre o servidor de desenvolvimento. Acesse http://localhost:5173 ou o endereço indicado no terminal. Para encerrar, pressione Ctrl+C. Nas próximas vezes, basta rodar o segundo comando. Em Linux ou macOS use npm no lugar de npm.cmd.

## Teste rápido

Abra a Área do admin e use a mesma senha informada na conversa. O código contém apenas o hash. Publique um sorteio com dois nomes fictícios em linhas separadas. Abra o endereço local em uma janela anônima e inicie o sorteio na primeira janela. Confira a contagem de 15 segundos e o resultado nas duas janelas.

Os dados ficam em .wrangler/state. Nenhum dado de produção acompanha o ZIP. As alterações locais não atualizam automaticamente o site publicado. O botão Compartilhar copia a origem atual, que no modo local só funciona no próprio computador.

## Onde editar

- app/page.tsx contém as telas, formulários e atualização dos resultados.
- app/globals.css e app/art.tsx definem o visual.
- app/api/route.ts valida o acesso administrativo e executa o sorteio.
- db/schema.ts e drizzle contêm o modelo e a migração inicial.
- scripts/init-local.sql prepara a tabela da versão inicial. Se alterar o modelo, gere e aplique as novas migrações conforme INFRAESTRUTURA.md.

Use npm.cmd run typecheck para verificar os tipos e npm.cmd run build para gerar a versão compilada. Não coloque a senha em texto aberto no repositório.
