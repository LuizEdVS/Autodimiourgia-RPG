# Discord solo ou em grupo · O Farol das Marés

A versão 0.7.0-beta.7 usa o chat da chamada ou um canal de texto da mesma comunidade. Os jogadores podem ficar na chamada enquanto escrevem. O programa roda em um único computador ligado e conectado. O bot ainda não ouve, grava ou fala. A narração usa as regras locais e o modo Discord não usa a API da OpenAI.

## Primeiro, experimente sem uma conta

Abra `INICIAR.cmd` e escolha **22** ou execute `node src/cli.ts simular-discord`. A demonstração usa duas contas fictícias. Sol tenta clicar no botão de Mar. O bot recusa, aceita o clique de Mar e calcula 14 + 3 = 17. O dado fixo aparece só nessa simulação. Nenhuma mensagem é enviada. O comando direto dispensa abrir o banco particular.

## Preparar um servidor de teste

No Discord, clique no **+** da barra de servidores. Escolha criar um servidor para amigos e dê um nome, por exemplo **Mesa de testes**. Use um canal de texto como **#mesa-rpg**. Deixe a entrada restrita aos participantes. Na primeira partida, basta um canal. Consulte as instruções oficiais para [criar um servidor](https://support.discord.com/hc/pt-br/articles/204849977) e [copiar IDs](https://support.discord.com/hc/pt-br/articles/206346498).

1. Crie uma aplicação exclusiva para a mesa no [portal do Discord](https://discord.com/developers/applications). Copie o **Application ID**. Na seção **Bot**, obtenha o token em um computador de confiança. Nunca envie o token ao chat, ao GitHub ou aos jogadores. Se ele for exposto, gere um novo.
2. Em **Installation**, configure **Guild Install** com os escopos `bot` e `applications.commands`. Permita ver o canal e enviar mensagens. Não é preciso dar permissão de administrador ou habilitar intents privilegiadas. Deixe **Interactions Endpoint URL** vazio para receber os comandos pelo Gateway.
3. Use o convite da opção **1** do assistente abaixo ou o link de instalação da aplicação para adicioná-la a um servidor em que você possa gerenciar aplicativos. Restrinja o canal de teste aos jogadores e ao bot. Confira se os jogadores podem usar comandos de aplicativos. Outras pessoas que enxergam esse canal também enxergam as respostas públicas da mesa.
4. Ative o modo desenvolvedor nas configurações avançadas do Discord. Copie os IDs do servidor, do canal da mesa e da conta que abrirá a partida. Para tentar usar o chat da chamada, copie o ID do canal de voz. Se o servidor bloquear comandos ali, use um canal de texto comum.
5. Convide a segunda pessoa para o servidor. Só o computador que executa o bot precisa do programa, de Node.js 24.12 ou superior e das configurações abaixo. Mantenha uma única instância do bot em execução.

## Assistente do Discord

No Windows, abra **DISCORD.cmd** com dois cliques. No terminal, use `node src/cli.ts configurar-discord`. Cada execução faz uma tarefa. Os IDs e o token precisam ser digitados novamente ao reabrir. A credencial fica em memória. O banco privado guarda os vínculos da partida.

| Opção | Quando usar | Resultado esperado |
|---|---|---|
| 1 · Convite | Com o ID do aplicativo e o do servidor | Cria localmente o endereço de instalação. Abra o link no navegador, confira o servidor e autorize. O convite é para instalar o bot. Convide seu amigo pelo próprio Discord. |
| 2 · Conferir | Depois de instalar | Consulta a identidade do bot, o tipo e servidor dos canais, a definição de /mesa e a disponibilidade do Gateway. Não altera comandos, envia mensagens ou inicia o jogo. |
| 3 · Registrar e iniciar | Se /mesa estiver ausente ou desatualizado | Confira os IDs e digite **REGISTRAR** para criar ou atualizar /mesa. Aguarde a mensagem de conexão. |
| 4 · Iniciar | Se /mesa estiver atual | Conecta o bot sem refazer o registro. Mantenha a janela aberta durante a partida. |

Para as opções 2 a 4, informe também o ID do canal e seu ID de usuário. Pressione Enter para pular os canais extras. Cole o token da seção **Bot** no campo oculto. O assistente não mostra caracteres enquanto você digita. Se só houver um canal, não repita o ID nos campos opcionais.

**Primeiro teste** · Use `/mesa abrir`, escolha seu personagem e mencione a pessoa convidada. Ela usa `/mesa entrar`. Confira uma rolagem e teste a ficha privada. A verificação da opção 2 não comprova permissão de envio nem visibilidade para os jogadores. Para encerrar a etapa, execute o roteiro no fim desta página.

## Configuração manual opcional no PowerShell

Abra o PowerShell dentro da pasta extraída que contém `INICIAR.cmd`. Use o bloco abaixo. Ele solicita os IDs e oculta o token enquanto você digita. Os valores são usados nesta janela. Feche a janela ao terminar.

~~~powershell
$env:DISCORD_APP_ID = Read-Host "ID da aplicação"
$env:DISCORD_GUILD_ID = Read-Host "ID do servidor"
$env:DISCORD_CHANNEL_ID = Read-Host "ID do canal da mesa"
$env:DISCORD_HOST_ID = Read-Host "Seu ID de usuário como anfitrião"
$env:DISCORD_NARRATION_ID = Read-Host "Canal de narração ou Enter"
$env:DISCORD_DICE_ID = Read-Host "Canal de dados ou Enter"
$env:DISCORD_TRANSCRIPT_ID = Read-Host "Canal de falas autorizadas ou Enter"
$segredo = Read-Host "Token do bot" -AsSecureString
try {
    $env:DISCORD_TOKEN = [System.Net.NetworkCredential]::new("", $segredo).Password
    .\INICIAR.cmd registrar
    if ($LASTEXITCODE -eq 0) { .\INICIAR.cmd discord }
} finally {
    Remove-Item -LiteralPath Env:DISCORD_TOKEN -ErrorAction SilentlyContinue
    $segredo.Dispose()
}
~~~

O registro cria ou atualiza somente o comando **/mesa** dessa aplicação no servidor indicado. Se já registrou a mesma versão, pode executar só o segundo comando com o ambiente configurado. Em outros sistemas use `node src/cli.ts registrar` e `node src/cli.ts discord`. O programa não carrega arquivos .env automaticamente.

Os três canais opcionais devem ser de texto, distintos, no mesmo servidor e restritos aos participantes. A narração e os resultados continuam aparecendo no canal principal. As cópias opcionais podem falhar sem invalidar a rolagem. O histórico de falas recebe somente o texto que a pessoa enviar por **/mesa fala**. Cada envio autoriza só aquela frase. Esse registro é manual e não transcreve áudio.

## Jogar

**Atualização para a 7C, beta.7** · Pause a mesa se estiver jogando e desligue a instância antiga com Ctrl+C. No programa atualizado, abra **DISCORD.cmd**, use **3** e confirme com **REGISTRAR**. Use o mesmo banco, canal e anfitrião. Após a conexão, recupere a partida com `/mesa cena` ou `/mesa continuar`. O banco v10 preserva as fichas e mesas anteriores. As duplas migradas da 7A começam a acumular XP a partir da migração.

Na beta.6, `/mesa continuar` substitui `/mesa retomar` e `/mesa reingressar` substitui `/mesa retornar`. A partida e as fichas permanecem no mesmo banco.

O anfitrião é o primeiro jogador. Ele controla o convite e pode fechar a mesa. Todos jogam e o programa conduz as cenas. No Discord, digite `/mesa`, selecione o subcomando e preencha os campos exibidos.

| Quem | Comando | O que acontece |
|---|---|---|
| Anfitrião | `/mesa abrir personagem:Mar limite:6` | Começa imediatamente. O limite opcional inclui o anfitrião e vai de 1 a 8. Sem limite explícito, são 8 vagas. |
| Anfitrião | `/mesa adicionar jogador:@colega` | Reserva uma vaga durante a aventura. Avise a pessoa no canal. |
| Anfitrião | `/mesa remover jogador:@colega` | Cancela um convite ou impede o retorno até um novo convite. |
| Participante | `/mesa sair` | Libera a vaga e cancela apenas o próprio pedido pendente. O anfitrião permanece. |
| Participante | `/mesa reingressar` | Reassume a ficha original se houver vaga ou novo convite após remoção. |
| Participante ativo | `/mesa grupo` e `/mesa resumo` | Consulta em particular a ordem de entrada e as vagas ou os efeitos públicos recentes e a cena. |
| Anfitrião | `/mesa abrir personagem:Mar parceiro:@colega` | Aguarda a entrada do parceiro antes de começar, como na 7A. |
| Pessoa convidada | `/mesa entrar personagem:Sol` | Entra com uma ficha nova e recebe o resumo público da cena. |
| Pessoa da vez | `/mesa acao texto:Examino as marcas da maré` | O bot propõe a perícia e exibe **Rolar d20**. Só a conta da vez pode clicar. |
| Pessoa da vez | `/mesa corrigir` | Invalida o botão antes da rolagem e permite escolher de novo. |
| Participante ativo | `/mesa cena` | Recupera a pergunta ou o botão atual sem sorteio extra. |
| Participante ativo | `/mesa ficha` | Responde só a quem pediu, com vida, bônus e XP. |
| Participante ativo | `/mesa historico` | Mostra os dados e os totais da partida atual ou da última encerrada no canal. Use `pagina` a partir de 13 resultados. |
| Participante ativo | `/mesa pausar` e `/mesa continuar` | Suspende as ações e continua no mesmo turno. |
| Participante ativo | `/mesa fala texto:Vou na frente` | Publica a fala no canal opcional de registro. Não avança o turno. |
| Anfitrião | `/mesa encerrar confirmacao:ENCERRAR` | Fecha a mesa atual e invalida os botões. Para voltar depois pelo Discord, prefira pausar. |

O jogo também aceita 1, 2 ou 3 em **acao**. O reconhecimento local procura verbos em português. Em caso de ambiguidade, escolha a manobra pelo número. O jogo segue as três cenas e os três finais do [guia do Farol](FAROL.md).

### Turnos e recompensas

Com uma pessoa ativa, o mestre fala com você no singular. A partir da segunda, passa ao plural. Convites pendentes não contam. O resumo conserva os resultados como foram narrados na época.

Cada personagem ativo age uma vez por cena, na ordem da primeira entrada. O pedido de dado em aberto tem prioridade. Se o último a agir sair, a cena termina assim que todos os demais tiverem jogado. A saída preserva resultados anteriores. Convide o grupo antes da primeira rolagem se quiser que todos joguem a primeira cena.

A dificuldade básica cai 1 ponto no solo, fica igual em dupla e aumenta 1 ponto por trio completo em grupos maiores. Cada cena divide 12 XP entre os ativos no fechamento, arredondando para baixo. Uma ausência não apaga a ficha. Remover alguém da mesa não altera as permissões do canal no Discord.

## Participação especial

O anfitrião pode combinar a saída de um personagem sem antecipá-la aos outros jogadores. A aventura do Farol dura uma sessão de três cenas. O convite vale apenas para essa mesa e para uma pessoa que ainda não tenha ficha nela.

1. Abra a mesa com `/mesa abrir` e deixe ao menos uma vaga livre. Para jogar em dupla com uma participação especial, use `limite:2` e deixe `parceiro` em branco. Aguarde a entrada antes da primeira rolagem.
2. Escolha `/mesa especial`, selecione `jogador`, `destino`, `regra` e `saida`. A resposta é privada. Avise a pessoa em particular para consultar `/mesa convite` no canal da mesa. O bot não envia mensagem direta.
3. O convidado lê o destino, a regra, o prazo e a pista privada. Se concordar, usa `/mesa aceitar` com o código mostrado e depois `/mesa entrar` com o nome do personagem. Para liberar a vaga antes da entrada, usa `/mesa recusar`.
4. O anfitrião pode rever os termos com `/mesa convite jogador:@colega`. Para alterar algo, cancele o convite com `/mesa remover` antes da entrada e faça outro. Cada proposta tem seu próprio código.
5. Ao fechar a cena combinada, o Diretor Narrativo aplica a consequência, encerra o acesso temporário e registra o que aconteceu. O grupo pode consultar o resultado com `/mesa resumo`.

**Exemplo para testar em dupla** · Selecione **Sacrifício heroico com morte do personagem**, **Obrigatório** e **Fim da sessão do Farol**. Pause antes do último dado e reinicie o bot. Use `/mesa continuar`, role e confira se o sacrifício ocorreu uma única vez. Em uma nova aventura, selecione **Evitável** para que um sucesso na última cena permita a sobrevivência.

| Regra | Como o destino pode ser evitado |
|---|---|
| Obrigatório | O destino aceito acontece mesmo com sucesso nos dados. |
| Provável | O convidado tira 18, 19 ou 20 no d20 da cena de saída, antes do bônus. |
| Evitável | O teste do convidado na cena de saída alcança a dificuldade. |
| Decisão coletiva | Pelo menos metade dos testes resolvidos na cena tem sucesso. |

As alternativas incluem morte heroica ou trágica, traição, revelação de vilão, desaparecimento, sequestro, transformação, promessa de retorno e passagem a NPC. A saída pode ocorrer após a cena atual, o vigia ou a última cena. A vaga expira mesmo se o personagem sobreviver. Uma promessa de retorno fica nas pendências para a próxima temporada.

Pausar ou reiniciar preserva o acordo. `/mesa sair`, remoção pelo anfitrião ou encerramento manual antes da hora cancelam a participação sem encenar o destino. Uma saída que concluiria uma cena em pausa exige continuar primeiro. Após a entrada, o vínculo temporário termina em definitivo nessa mesa. Para uma ausência com reingresso, use um convite comum desde o início.

**Privacidade** · Os termos ficam no banco local e nas cópias privadas, acessíveis a quem administra esses arquivos. As consultas do acordo usam respostas visíveis apenas ao solicitante. Não escreva pistas em comandos públicos, ações ou falas. O bot não altera permissões de leitura do canal. A história preserva o acontecimento público e a testemunha que o presenciou. A informação só chega a outros NPCs se for transmitida.

## Retomar e proteger a partida

Use **Ctrl+C** para desligar o bot. Reinicie com o mesmo banco, aplicativo, servidor, canal e anfitrião. Use **/mesa cena** ou **/mesa continuar**. Se faltou a resposta de um clique, confira **/mesa historico** antes de tentar de novo. Uma mesa ativa não aparece na retomada local da opção 17. Depois do encerramento antecipado, a partida incompleta fica disponível localmente em pausa.

A versão 10 do banco privado registra os IDs usados nos vínculos e na deduplicação, as fichas e a partida. O texto de ação confirmado fica no diário local. Tokens de acesso não entram no banco. As falas enviadas ao canal opcional ficam no Discord. Não digite segredos em ações, nomes ou falas. A criação de uma cópia ocorre no encerramento da mesa com personagens, na conclusão da história e no desligamento normal do bot quando houver alterações. Consulte o [guia de recuperação](RECUPERACAO.md).

## Validação que falta em servidor real

- Jogar uma aventura solo. Abrir outra com seis vagas e passar de quatro para seis participantes. Testar saída, remoção, reinício, novo convite e retorno. Conferir XP, histórico e ordem dos turnos.
- Conferir que o comando aparece e o bot consegue responder no canal escolhido.
- Usar duas contas. Tentar o botão de outra pessoa, pausar antes do clique, reiniciar o bot e recuperar o mesmo teste.
- Conferir que o resultado aparece uma vez, que a ficha é privada e que os canais opcionais recebem apenas os dados escolhidos.
- Encerrar, abrir outra mesa e tentar o botão anterior. Conferir o histórico e a cópia de segurança.

Os testes locais usam respostas simuladas e uma conexão WebSocket e HTTP em rede local. Não exigem token. A validação no Discord depende de um bot instalado. Referências oficiais para [instalação](https://docs.discord.com/developers/quick-start/getting-started), [comandos](https://docs.discord.com/developers/interactions/application-commands), [respostas](https://docs.discord.com/developers/interactions/receiving-and-responding) e [Gateway](https://docs.discord.com/developers/events/gateway).
