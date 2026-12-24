# Autodimiourgia RPG

**v0.8.0-beta.3 · 5A concluída · 5B adiada · Etapa 8 · Voz em validação · Mesa local em português**

O último barco do porto desapareceu dentro da lente de um farol. Uma barqueira ouve o sino tocar debaixo d’água. Dois jogadores têm seis ações para trazer a tripulação de volta.

[Baixar o código](https://github.com/LuizEdVS/Autodimiourgia-RPG/archive/refs/heads/main.zip) · [Guia da aventura](docs/FAROL.md) · [Plano de desenvolvimento](docs/PLANO.md) · [Como contribuir](CONTRIBUTING.md)

## Licença

O Autodimiourgia RPG é um projeto de código disponível sob a [PolyForm Noncommercial License 1.0.0](LICENSE). Você pode jogar com amigos, estudar o código, adaptá-lo e [enviar melhorias](CONTRIBUTING.md) para fins não comerciais.

Ao distribuir cópias, mesmo parciais ou modificadas, inclua o texto da licença ou o [endereço oficial](https://polyformproject.org/licenses/noncommercial/1.0.0) e preserve o aviso de autoria de LuizEdVS em [NOTICE](NOTICE).

A licença não concede autorização geral para vender o bot ou oferecer acesso pago. Para usos fora das permissões da licença, obtenha autorização dos titulares dos direitos. Dependências, modelos e outros materiais de terceiros mantêm suas próprias licenças.

## Simular o orçamento sem gastar

Abra **INICIAR.cmd** e escolha **23**. A dupla joga uma aventura com narração simulada. O comando `custo` mostra estimativas e reservas por sessão, campanha e agente. O jogo passa para a narração local quando faltar saldo. A simulação nunca acessa a API, mesmo com uma chave no computador. [Veja o teste de duas tentativas](docs/FAROL.md#simulação-do-orçamento).

## Discord em teste

**Primeira instalação no Windows** · [Crie o servidor e o aplicativo](docs/DISCORD.md#preparar-um-servidor-de-teste). Abra **DISCORD.cmd**. A opção **1** gera o convite do bot sem pedir token. Para conferir os canais sem publicar, use **2**. Para registrar e iniciar, use **3**. Nas próximas partidas, escolha **4**. Digite o token somente no campo oculto do assistente.

A opção **22** demonstra a partida de duas contas fictícias e o bloqueio de um clique indevido. Para testar com amigos, siga o [guia de instalação e comandos do Discord](docs/DISCORD.md). A integração usa texto e botões, com narração local, sem chamadas pagas à OpenAI. Para jogar solo, use `/mesa abrir` só com o personagem. Para reunir até oito jogadores, use `/mesa adicionar` e peça que os convidados usem `/mesa entrar`. Após uma pausa, use `/mesa continuar`. Se saiu e quer recuperar a ficha, use `/mesa reingressar`. A versão 0.8 requer atualizar o comando com a opção **3** de **DISCORD.cmd**. A validação de grupos no servidor está pendente. A voz é opcional.

### Voz local no Windows

Use **PREPARAR_VOZ.cmd** uma vez para instalar e testar a voz. Na partida, entre na chamada e escolha `/mesa voz` com `entrar`. Use `narrar` para ouvir a cena e `ouvir` para autorizar uma fala. Diga “Mestre, pode seguir” no fim. Em `/mesa revisar`, confira ou corrija o rascunho privado mesmo se o bot perder a frase final. [Veja o roteiro de teste, as permissões e a privacidade](docs/VOZ.md).

### Participações especiais

Com uma vaga livre, o anfitrião usa `/mesa especial`. A pessoa convidada consulta `/mesa convite`, lê os termos e decide se aceita. Após a confirmação, usa `/mesa entrar`. O Diretor Narrativo local registra apenas a consequência pública no diário. [Veja o teste em dupla e as regras de saída](docs/DISCORD.md#participação-especial).

## Jogar em dupla

Abra **INICIAR.cmd**, escolha **16** e dê dois nomes fictícios. Na sua vez, escolha uma ação como `1 Procuro pegadas no cais`. Espere o pedido de teste e digite **rolar**. A mesa sorteia o d20, soma a perícia e aplica as consequências. Os dois jogadores se revezam no mesmo terminal.

| Opção | Função |
|---|---|
| **16** | Começa O Farol das Marés com narração local, sem chave ou conexão. |
| **17** | Retoma uma partida salva, inclusive com teste pendente. |
| **18** | Cria uma partida com narração por IA após configurar uma chave própria e definir os limites. A API pode gerar cobrança. [Veja o que é enviado e como configurar](docs/FAROL.md#narração-opcional-da-openai). |

Use `pausa` para conversar fora do jogo, `voltar` para continuar e `sair` para retornar ao menu. A opção **15** continua disponível para experimentar as duas vilas e a memória dos descendentes.

## Salvar e recuperar

| Opção | Função |
|---|---|
| **19** | Após abrir uma campanha em **2**, consulte a retomada, o histórico e, com confirmação, os lembretes privados do mestre. |
| **20** | Crie uma cópia verificada de todas as campanhas do banco. Guarde-a em local privado. |
| **21** | Recupere o banco e uma cópia do programa em uma pasta vazia sem substituir a mesa atual. |

O Farol também aceita `resumo` durante a partida. Para recuperar uma mesa que não abre, consulte o [guia de restauração](docs/RECUPERACAO.md). Os pacotes cobrem o banco. Guarde mapas, imagens e demais arquivos externos separadamente.

## Abrir a mesa

Use **Node.js 24.12 ou superior**. O programa usa o SQLite do Node. O modo local dispensa cadastro, chave de API, pacotes adicionais e internet depois do download.

**Windows** — Extraia o ZIP e abra `INICIAR.cmd` na pasta que contém o README. Para atualizar, mantenha a pasta do programa ao lado da mesma pasta de dados.

Se o Windows pedir o Node.js, confira se está abrindo o `INICIAR.cmd` mais recente. Ele procura uma versão compatível no PATH, nas pastas de instalação do Windows e no ambiente local do Codex, quando disponível. Se nenhuma for encontrada, [instale o Node.js](https://nodejs.org/) na versão 24.12 ou superior e abra o arquivo novamente. A pasta `RPG IA` pode ficar onde está.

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

Para ver o reencontro, rode **`node src/cli.ts geracoes`**. Nos anos 2 e 4 nascem Noa e Rosa. No ano 10, Lia só pode contar a história se a ouviu. Bento falece no ano 15. No ano 30, o medalhão desperta uma pergunta, e a carta pode confirmar o parentesco. As duas demonstrações usam apenas dados fictícios em memória e falas geradas por regras locais.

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

## Opção 14 · Famílias e calendário

Abra uma campanha e crie NPCs em **13** ou fichas em **4**. O painel familiar usa um ID próprio por pessoa para distinguir, por exemplo, o NPC 1 da ficha 1.

| Dentro de 14 | O que fazer |
|---|---|
| **1 e 2** | Consulte pessoas e defina a idade atual. Idades desconhecidas continuam em branco. Ao cadastrar a idade pela primeira vez, você fixa o ano de nascimento. |
| **3** | Registre filiação ou adoção na ordem responsável e filho. Casamento, contato e convivência são recíprocos. Nenhum vínculo transmite memórias sozinho. |
| **4** | Planeje o nascimento de um NPC para um ano futuro. O primeiro vínculo será com o responsável escolhido. Depois, use 3 para adicionar outro vínculo. |
| **5 e 6** | Configure a morte natural e avance até um ano absoluto. Para simular dez anos e depois mais vinte, informe 10 e 30. Confirme com **SIM**. Não há retrocesso. |
| **7 e 10** | Consulte a descendência ou exporte uma árvore HTML privada. Abra o arquivo indicado pelo terminal no navegador. Cada exportação gera um novo retrato da família. |
| **8 e 9** | Simule um encontro e consulte o histórico. Digite a pista conhecida, por exemplo “medalhão de cobre”. Só confirme uma carta se o documento tiver sido verificado na história. |

Cada campanha começa no ano zero. O campo livre de data da cena continua disponível. A morte natural vem desativada e só afeta NPCs com idade-limite definida. Ao reativar a regra, limites já ultrapassados se aplicam no primeiro ano seguinte. Um falecimento no ano previsto do nascimento ou antes cancela esse nascimento. A ficha do jogador nunca morre por essa regra.

Para transmitir um relato, use **13 → 3** enquanto ambos os NPCs estão vivos. Um familiar pode recontar o que ouviu depois que a fonte original falece. O reencontro compara o sinal com a lembrança do anfitrião. Uma carta verificada pelo operador só confirma a linhagem quando há também um antepassado identificado na lembrança e um caminho de filiação ou adoção até o visitante.

## Onde ficam as histórias

A pasta **RPG IA** é criada ao lado da pasta do código. Ela guarda o banco `autodimiourgia.db` e as cópias de migração. Para indicar outro local, defina a variável de ambiente `AUTODIMIOURGIA_DATA_DIR` com um caminho absoluto externo ao Git. A mudança de pasta não transfere o banco. O programa não lê arquivos .env automaticamente.

- A migração de bancos v1 a v9 para v10 ensaia as mudanças numa cópia e compara os dados em `backups` antes de atualizar as tabelas. Para uma cópia manual, feche o programa e copie toda a pasta privada.
- As árvores HTML ficam em **RPG IA** e contêm nomes e vínculos da família escolhida. Trate os arquivos como privados.
- O diário público da campanha só exibe eventos da mesa. O operador local tem acesso às notas privadas. Não há contas autenticadas nem criptografia do banco pelo programa.
- Cada ação confirmada grava evento e alterações juntos. Reprocessar a mesma chave não reaplica o efeito. Digitar a ação novamente no menu cria outra chave.
- Para compartilhar o projeto, envie o link do repositório. Mantenha a pasta privada, registros do terminal, fichas e credenciais fora dos commits e das issues.

## Verificar o projeto

~~~sh
node src/cli.ts vila
node --test tests/base.test.ts tests/budget.test.ts tests/campaigns.test.ts tests/memories.test.ts tests/generations.test.ts tests/lighthouse.test.ts tests/sessions.test.ts tests/backups.test.ts tests/discord.test.ts tests/discordNetwork.test.ts tests/discordSetup.test.ts
~~~

A primeira linha compara duas vilas temporárias em memória. A segunda requer Git e exercita isolamento, privacidade, inventário, recuperação, migração e uso pelo terminal. Em ambientes sem permissão para criar junções, o teste sinaliza que simulou a resolução do caminho.

## Próxima entrega

A integração com a IA foi testada com respostas simuladas. A etapa 5A foi concluída. A validação com o serviço real ficou para a 5B. A etapa 06 foi validada em Linux com dados fictícios. A mesa em dupla da 7A foi confirmada no Discord. O modo solo da 7B foi validado no Discord. Falta testar com quatro a seis pessoas.

Projeto de **LuizEdVS**, desenvolvido com apoio de IA. Sugestões e relatos reproduzíveis são bem-vindos nas [issues](https://github.com/LuizEdVS/Autodimiourgia-RPG/issues).
