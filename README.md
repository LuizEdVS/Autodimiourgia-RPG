# Autodimiourgia RPG

**0.1.0 · Etapa 01 · Base local**

A meta é uma mesa com mestre de IA, campanhas persistentes e personagens que lembram o que viveram. Esta versão prepara o armazenamento e executa uma demonstração offline. Ainda não tem partida jogável, bot de voz, fichas persistentes ou chamadas a modelos de IA.

## Comece aqui

Use Node.js 24.12 ou superior. O projeto usa apenas módulos internos, incluindo SQLite. Para os testes de Git, instale também o Git. Não há dependências para baixar via npm.

1. Mantenha a pasta do programa ao lado de uma pasta chamada **RPG IA**. Se ela não existir, o programa a criará ao iniciar. Mantenha a pasta pai fora de qualquer repositório.
2. No Windows, abra **INICIAR.cmd**. No terminal, use os dois comandos abaixo na pasta do programa.
3. Confira o caminho exibido e a mensagem sobre as vilas A e B. A demonstração move Bento apenas na primeira cópia. Fechar a janela não apaga o banco.

~~~powershell
node src/cli.ts iniciar
node src/cli.ts vila
~~~

O segundo comando funciona sozinho. Cria duas cópias da Vila do Cedro em memória, verifica se começam idênticas e se alterar uma deixa a outra intacta. Depois descarta as duas. Para testar outra pasta, defina a variável de ambiente AUTODIMIOURGIA_DATA_DIR com um caminho absoluto antes de iniciar. Para voltar ao padrão, remova a variável. Alterar o caminho não transporta dados de um lugar para outro.

## O que fica em cada lugar

| Local | Conteúdo |
|---|---|
| Pasta deste projeto | Código, testes fictícios, documentação, modelo vazio de configuração |
| Pasta externa RPG IA | Banco autodimiourgia.db com metadados de versão, espaços para campanhas, jogadores, mapas, memórias, transcrições, cópias e extensões particulares |

Os diretórios de extensões estão reservados. Esta versão não carrega plugins nem cria backups automaticamente. A separação reduz o risco de publicar arquivos por engano. Os dados locais não são criptografados pelo aplicativo. Não compartilhe a pasta privada, capturas do caminho local ou logs sem revisão.

## Desenvolvimento

~~~powershell
node --test tests/base.test.ts
~~~

Somente o diretório do programa deve ter um Git. Se recebeu um ZIP e deseja desenvolver, rode **git init -b main** dentro da pasta do código após verificar que não está em outro Git. O ZIP não inclui histórico ou conexão remota. Consulte CONTRIBUTING.md antes de adicionar mudanças.

## Próximo marco

A etapa 02 vai criar as entidades de jogador, personagem, universo, campanha, temporada, sessão e evento. A cena de demonstração de hoje servirá para verificar isolamento e retomada. Veja docs/PLANO.md.
