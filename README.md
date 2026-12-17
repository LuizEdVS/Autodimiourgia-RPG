# Autodimiourgia RPG

**v0.3.0 · 3 de 12 etapas · Mesa local em português**

Quem viu o furto? Quem só percebeu a falta da bolsa? A mesa guarda uma versão dos acontecimentos para cada NPC. Nesta versão, você administra as percepções pelo terminal e pode comparar duas vilas fictícias sem abrir sua campanha.

[Baixar o código](https://github.com/LuizEdVS/Autodimiourgia-RPG/archive/refs/heads/main.zip) · [Plano de desenvolvimento](docs/PLANO.md) · [Como contribuir](CONTRIBUTING.md)

> Esta versão é um gerenciador local de campanhas pelo terminal. A narração por IA, a interpretação automática de regras, as rolagens e a chamada no Discord ainda estão no plano.

## Abrir a mesa

Use **Node.js 24.12 ou superior**. O programa usa o SQLite do Node. Não exige cadastro, chave de API, instalação de pacotes ou internet depois do download.

**Windows** — Extraia o ZIP e abra `INICIAR.cmd` na pasta que contém o README. Para atualizar, mantenha a pasta do programa ao lado da mesma pasta de dados.

**Terminal** — Com Git instalado, execute os comandos abaixo em uma pasta fora de outros repositórios.

~~~sh
git clone https://github.com/LuizEdVS/Autodimiourgia-RPG.git
cd Autodimiourgia-RPG
node src/cli.ts mesa
~~~

## Experimente as duas vilas

Na pasta do programa, rode `node src/cli.ts memoria`. O teste usa apenas memória temporária.

| Pessoa | Vila A | Vila B |
|---|---|---|
| Lia | O pai conta quem o resgatou. | O pai guarda a história. |
| Rosa | A mãe menciona apenas o medalhão. Rosa pede uma pista. | Não conhece a história. |
| Nilo | Reconhece a pessoa que levou a bolsa. | Só sabe que a bolsa sumiu. |

As falas são exemplos gerados por regras locais. O parentesco é parte do exemplo. O calendário familiar entra na etapa 04.

## Crie sua campanha

| Opção | Experimento |
|---|---|
| **1** · Criar campanha | Dê um nome à campanha e ao universo. Informe o sistema e a versão das regras. Por enquanto são identificadores. |
| **3** · Novo jogador | Cadastre um apelido. O programa mostra o ID desse perfil. |
| **4** · Criar ficha | Selecione o ID do jogador, dê um nome ao personagem e informe a vida inicial. |
| **8** · Itens | Digite “Mapa” e a quantidade 2. Para retirar uma unidade, use o mesmo nome e -1. |
| **10** · Cena | Registre um lugar, uma data dentro do jogo e uma descrição pública. |
| **0** · Sair | Feche e abra novamente. Use **2** e **5** para selecionar a campanha e a ficha. A cena e os itens continuarão lá. |

Crie outra campanha com **1** e reutilize o jogador com **4**. A segunda ficha começa com o inventário vazio, mesmo quando os personagens têm nomes iguais.

O menu também permite consultar o diário (**6**), abrir uma nova sessão ou temporada (**7**), ajustar a vida (**9**), escrever notas (**11**) e consultar anotações individuais ou do mestre (**12**).

## Teste a opção 13 · NPCs e memórias

1. Com a ficha selecionada, use **11** e escolha **mestre** para registrar um fato privado associado ao personagem. O diário da mesa não mostra essa nota.
2. Em **13**, use **1** para criar dois NPCs. Com **2**, escolha o primeiro e o evento. Informe só o que ele percebeu. Para simular um furto sem testemunhas, selecione **desaparecimento** e digite `-` como pista.
3. Use **3** para transmitir uma lembrança. Escolha se o ouvinte recebe a identidade e a pista. A confiança só pode se manter ou cair. Gratidão, medo, rancor e confiança dependem da reação de cada ouvinte.
4. Use **4** para formular uma hipótese a partir de uma pista sem identificação. Com **5**, veja o que o NPC sabe e a frase de exemplo. Use **0** para voltar.

O reconhecimento direto exige uma pista e confiança mínima de 70/100, valor escolhido para o protótipo. Uma suspeita permanece incerta mesmo quando repetida. A relação pode ser dirigida a uma pessoa ou a um grupo explicitamente identificado. A opção 13 é administrativa e mostra fatos privados na seleção de eventos. Evite nomes e segredos no texto livre de pistas. O filtro de nomes não cobre apelidos ou identificações indiretas.

## Onde ficam as histórias

A pasta **RPG IA** é criada ao lado da pasta do código. Ela guarda o banco `autodimiourgia.db` e as cópias de migração. Para indicar outro local, defina a variável de ambiente `AUTODIMIOURGIA_DATA_DIR` com um caminho absoluto externo ao Git. A mudança de pasta não transfere o banco. O programa não lê arquivos .env automaticamente.

- A migração de bancos v1 ou v2 para v3 verifica uma cópia em `backups` antes de criar as tabelas. Para uma cópia manual, feche o programa e copie toda a pasta privada.
- O diário público da campanha só exibe eventos da mesa. O operador local tem acesso às notas privadas. Não há contas autenticadas nem criptografia do banco pelo programa.
- Cada ação confirmada grava evento e alterações juntos. Reprocessar a mesma chave não reaplica o efeito. Digitar a ação novamente no menu cria outra chave.
- Para compartilhar o projeto, envie o link do repositório. Mantenha a pasta privada, registros do terminal, fichas e credenciais fora dos commits e das issues.

## Verificar o projeto

~~~sh
node src/cli.ts vila
node --test tests/base.test.ts tests/campaigns.test.ts tests/memories.test.ts
~~~

A primeira linha compara duas vilas temporárias em memória. A segunda requer Git e exercita isolamento, privacidade, inventário, recuperação, migração e uso pelo terminal. Em ambientes sem permissão para criar junções, o teste sinaliza que simulou a resolução do caminho.

## Próxima entrega

A etapa 04 vai conectar famílias, passagem dos anos e relatos. O objetivo é reencontrar descendentes que possam contar histórias recebidas em vida, sem compartilhar automaticamente as memórias dos parentes.

Projeto de **LuizEdVS**, desenvolvido com apoio de IA. Sugestões e relatos reproduzíveis são bem-vindos nas [issues](https://github.com/LuizEdVS/Autodimiourgia-RPG/issues).
