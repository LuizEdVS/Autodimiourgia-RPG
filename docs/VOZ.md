# Voz e transcrição no Discord

A voz é opcional. O bot entra na chamada do anfitrião e escuta **uma fala autorizada por vez**. Os comandos e os dados continuam no canal de texto. A narração foi ouvida na chamada real. A escuta e a correção privada funcionaram na chamada solo. A precisão da transcrição ainda varia.

## Primeiro uso no Windows

1. Use Node.js 24.12 ou superior e uma voz do Windows em português do Brasil. Para instalar em outro computador, tenha pnpm 11 disponível. O iniciador também procura o pnpm fornecido com o ambiente Codex no Windows.
2. Execute **PREPARAR_VOZ.cmd** na pasta do projeto. A primeira execução usa internet para instalar os pacotes fixados em `voz/pnpm-lock.yaml` e baixar o modelo multilíngue [Whisper Base](https://huggingface.co/onnx-community/whisper-base). O teste usa três frases sintéticas. Não pede token, não capta o microfone e não abre uma partida. Repita o preparo depois de restaurar uma instalação em outra pasta.
3. No Discord, conceda ao bot as permissões **Ver canal**, **Conectar** e **Falar** somente na chamada privada de teste. O convite básico do assistente continua limitado a texto. Mantenha o canal de comandos e os canais opcionais restritos aos participantes.
4. Desligue a instância antiga do bot antes de iniciar a nova. Atualize `/mesa` pela opção 3 de **DISCORD.cmd**. Nas próximas vezes, use 4. Um iniciador privado que registra comandos desatualizados automaticamente pode ser usado no lugar do assistente.

## Teste solo

Abra uma partida com `/mesa abrir` e entre em um canal de voz comum do mesmo servidor. Os comandos abaixo são enviados no canal de texto configurado. Em `/mesa voz`, selecione o campo `opcao`.

| Opção | Resultado |
|---|---|
| `entrar` | O anfitrião chama o Mestre. Só podem estar na chamada membros ativos da partida e o próprio bot. |
| `estado` | Mostra em privado se está conectando, conectado ou desligado. |
| `narrar` | Lê a cena atual para a chamada. As rolagens seguintes geram narração automática. |
| `ouvir` | Autoriza uma única fala sua. Espere o aviso público antes de começar. |
| `parar` | Qualquer participante interrompe áudio e escuta e apaga os rascunhos. A mesa segue por texto. |
| `sair` | O anfitrião desconecta a voz sem encerrar a partida. |

Espere o Mestre acabar de falar. Selecione `ouvir` e diga **“Vou investigar a torre. Mestre, pode seguir.”** A partir da beta.3, “Mestre, pode prosseguir” também é aceito no fim da fala. A escuta termina após 3 segundos sem receber áudio ou ao atingir o limite total de 15 segundos. O reconhecimento ocorre localmente e pode levar alguns segundos.

Use `/mesa revisar` sem parâmetros. Só você vê seu rascunho. Se ainda estiver processando, repita a consulta. Quando o bot reconhece a frase final, remove esse trecho. Se não reconhecer, mostra em privado o texto captado para você conferir. Nenhuma ação ou publicação ocorre só por falar. Mesmo sem o final, você pode confirmar o trecho com o código.

- **Ação** · Se o texto estiver correto, use `/mesa revisar` com `usar:acao` e o código exibido. O bot verifica o turno e a intenção. Clique em **Rolar d20** somente depois de conferir a perícia. Uma interpretação ambígua pede esclarecimento.
- **Fala** · Com `usar:fala` e o código, a frase é publicada no canal opcional de transcrição, com o nome do personagem. Isso não consome o turno.
- **Correção** · Para corrigir uma palavra, use `/mesa revisar` com `codigo` e o campo `ajuste` contendo a frase inteira corrigida. Deixe `usar` em branco. Confira o novo rascunho e confirme com o novo código. O prazo original continua valendo. Para apagar, escolha `usar:descartar`.

Se a revisão indicar que o áudio não chegou ou ficou quase mudo, confira a entrada de voz no Discord. Se o bot entendeu apenas a frase final, espere o aviso de escuta antes de dizer a ação. Trechos com mais de 240 caracteres devem ser divididos. Links e credenciais detectados pelo filtro são descartados.

## Limites e privacidade

O bot usa os eventos de servidor e estado de voz do Gateway. A biblioteca [@discordjs/voice](https://discord.js.org/docs/packages/voice/0.19.2) gerencia a [conexão de voz](https://docs.discord.com/developers/topics/voice-connections) e o protocolo DAVE. A recepção individual depende da compatibilidade da biblioteca com o Discord. Não use canais de palco. Se houver falha, confira as permissões, a rede e `estado`. O texto continua disponível.

O processamento de voz não envia o áudio para uma API de IA. O áudio da chamada passa pelo próprio Discord. O bot processa os trechos em memória. Cada rascunho não confirmado expira em até 60 segundos ou na mudança de turno. Pausar a mesa interrompe a voz e invalida as autorizações. Após uma desconexão, verifique o estado antes de pedir nova escuta. Se entrar uma conta fora da partida, o bot desliga a voz.

As ações confirmadas e resolvidas ficam no diário local e nos backups da campanha. Falas publicadas ficam no canal até serem excluídas conforme as permissões e regras do servidor. As respostas privadas já enviadas pelo Discord seguem o comportamento da plataforma. O prazo de 60 segundos vale para a cópia em memória do bot. Use fones para reduzir o eco do ambiente.

## Conferência com duas pessoas

Entre na partida com as duas fichas antes de conectar a voz. Cada participante solicita sua vez de falar. Confira se o outro não consegue ver ou aprovar o rascunho. Teste a pausa durante a captura, a entrada de um terceiro, a recusa de escuta e a continuação por texto. Registre os tempos e os erros sem guardar gravações ou credenciais.

Para repetir o ensaio local sem baixar o modelo de novo, use `node src/voiceCheck.ts`. O comando `npm test` cobre os fluxos simulados sem baixar pacotes ou usar os serviços de voz.
