# Autodimiourgia RPG

**v0.2.0 · 2 de 12 etapas · Mesa local em português**

Uma mesa de RPG em que todos os amigos poderão jogar enquanto a IA conduz a aventura. A primeira peça já funciona offline. Crie duas campanhas, use o mesmo jogador em ambas e volte à cena que deixou salva em cada uma.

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

## Experimente em dois minutos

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

## Onde ficam as histórias

A pasta **RPG IA** é criada ao lado da pasta do código. Ela guarda o banco `autodimiourgia.db` e as cópias de migração. Para indicar outro local, defina a variável de ambiente `AUTODIMIOURGIA_DATA_DIR` com um caminho absoluto externo ao Git. A mudança de pasta não transfere o banco. O programa não lê arquivos .env automaticamente.

- A migração da versão 1 do banco para a 2 verifica uma cópia em `backups` antes de criar as tabelas. Para uma cópia manual, feche o programa e copie toda a pasta privada.
- O diário público da campanha só exibe eventos da mesa. O operador local tem acesso às notas privadas. Não há contas autenticadas nem criptografia do banco pelo programa.
- Cada ação confirmada grava evento e alterações juntos. Reprocessar a mesma chave não reaplica o efeito. Digitar a ação novamente no menu cria outra chave.
- Para compartilhar o projeto, envie o link do repositório. Mantenha a pasta privada, registros do terminal, fichas e credenciais fora dos commits e das issues.

## Verificar o projeto

~~~sh
node src/cli.ts vila
node --test tests/base.test.ts tests/campaigns.test.ts
~~~

A primeira linha compara duas vilas temporárias em memória. A segunda requer Git e exercita isolamento, privacidade, inventário, recuperação, migração e uso pelo terminal. Em ambientes sem permissão para criar junções, o teste sinaliza que simulou a resolução do caminho.

## Próxima entrega

Um comerciante percebeu a falta de um objeto. Ele sabe quem o levou? Na Etapa 03 vamos separar o que aconteceu do que cada NPC viu, ouviu ou apenas suspeita.

Projeto de **LuizEdVS**, desenvolvido com apoio de IA. Sugestões e relatos reproduzíveis são bem-vindos nas [issues](https://github.com/LuizEdVS/Autodimiourgia-RPG/issues).
