# Como contribuir

1. Reproduza o comportamento com nomes fictícios e uma pasta de testes descartável. Evite dados de partidas em exemplos, problemas, imagens, falas e títulos de commits.
2. Faça uma alteração por vez. Atualize os testes e a documentação.
3. Selecione explicitamente os arquivos públicos com git add. Nunca inclua credenciais ou o diretório de dados. Execute os comandos a seguir antes de criar um commit.

~~~powershell
node --test tests/base.test.ts tests/campaigns.test.ts tests/memories.test.ts tests/generations.test.ts tests/lighthouse.test.ts tests/sessions.test.ts tests/backups.test.ts tests/discord.test.ts tests/discordNetwork.test.ts
git status --short
node tools/verificar.ts
git diff --cached
~~~

O verificador revisa o índice inteiro do Git, inclusive arquivos já selecionados cujo conteúdo em disco mudou. Recusa links, conflitos, caminhos fora da lista pública, certos formatos de token, caminhos pessoais comuns e configurações com valores. É uma verificação manual por comando. Não analisa commits anteriores e não detecta todos os segredos ou detalhes narrativos. Revise o conteúdo. Se um novo caminho legítimo for necessário, altere a lista e teste a inclusão.

## Envie uma proposta

Abra uma issue com o comportamento esperado, o observado e passos usando dados fictícios. Em pull requests, descreva o impacto nas fichas antigas, os testes e o caminho para desfazer uma migração. Não inclua o banco local nem material de terceiros sem autorização.

## Licença das contribuições

Envie apenas material que você tenha o direito de licenciar. Ao propor uma contribuição para inclusão no projeto, você a disponibiliza sob a [PolyForm Noncommercial License 1.0.0](LICENSE), salvo acordo específico em separado. Você mantém a autoria da sua contribuição.

Preserve o aviso obrigatório em [NOTICE](NOTICE). Ao incluir dependências ou materiais de terceiros, informe a origem e a licença na proposta para permitir a revisão de compatibilidade.
