# O Farol das Marés

Uma aventura para duas pessoas no mesmo terminal. Vocês alternam seis ações no total e podem terminar a partida mesmo se todos os testes falharem. A aventura usa regras próprias, **Farol d20, versão 1**. Não é necessário conhecer outro sistema.

## Primeira partida

1. Abra `INICIAR.cmd` no Windows ou rode `node src/cli.ts mesa` no terminal. Escolha **16** para jogar offline.
2. Digite dois nomes fictícios diferentes. Cada aventura cria uma campanha, dois perfis e duas fichas com três pontos de vida. As campanhas anteriores permanecem separadas.
3. Na vez do guia, digite `1 Procuro marcas de sal perto dos degraus`. A mesa pede um teste de investigação. Você também pode escrever somente `1` para usar a ação sugerida.
4. Digite **rolar**. Se o d20 cair em 14, a mesa soma o bônus de 3 e registra 17. Contra dificuldade 12, é sucesso. A próxima pessoa decide o que fazer.
5. Em qualquer turno, use `ficha` para conferir a dupla ou `regras` para rever os cálculos. Você também pode escrever apenas “Examino a água”. O programa procura verbos da ação e sugere a perícia antes da rolagem. Se houver dúvida, ele pede uma escolha. O número explícito tem prioridade.

| Ordem | Papel | 1 · Investigar | 2 · Agir | 3 · Convencer |
|---|---|---:|---:|---:|
| Primeiro | Guia | +3 | +1 | +2 |
| Segundo | Piloto | +1 | +3 | +2 |

O programa sorteia um inteiro de 1 a 20 e soma a perícia da ficha. Empatar com a dificuldade vale sucesso. O pedido fica salvo antes de jogar. Repetir o mesmo pedido devolve o resultado original. O próximo turno só aceita outra rolagem depois de uma nova escolha.

## Comandos durante a sessão

| Comando | Efeito |
|---|---|
| `corrigir` | Descarta somente um pedido ainda sem rolagem, para escolher outra ação. |
| `pausa` | Suspende a aventura. O terminal ignora tudo exceto `voltar` e `sair`. O texto digitado pode ficar visível no terminal. |
| `voltar` | Retoma o mesmo turno após a pausa. |
| `sair` | Volta ao menu. Use **17** e o ID da partida para continuar. Uma partida pausada permanece pausada. |
| `diário` | Mostra as ações confirmadas. Depois do final use **2** para abrir a campanha e **6** para ler o diário. |
| `custo` | Mostra o número de tentativas, as reservas e os saldos, a cotação manual, estimativas em dólares e reais e as chamadas sem medição. |
| `local` | Desliga a IA na partida aberta. Para habilitá-la novamente, saia e retome em **17** com saldo disponível. |

A opção 17 lista aventuras em andamento. A campanha usa uma única sessão até o final. Evite editar vida e cena pelo menu de administração durante a aventura. O terminal é compartilhado e não autentica jogadores.

<details>
<summary>Regras do combate e dos três finais · contém spoilers</summary>

- No cais, a dificuldade é 12. Um sucesso reduz a dificuldade do vigia de 14 para 11.
- Na torre, o guia tem a iniciativa e o piloto age em seguida. A cada sucesso uma corrente cai. Cada falha provoca um contra-ataque que retira um ponto de vida de quem agiu. O encontro termina após as duas ações.
- Na lente, a dificuldade é 10 se ambas as correntes caíram e 13 caso contrário. Sem sucesso na lente, os barcos continuam presos. Com ao menos um sucesso na lente, o menino volta. Com esse resgate e quatro ou mais sucessos ao longo da aventura, todos voltam.

</details>

## Simulação do orçamento

A opção **23** cria uma campanha de teste no banco privado. Usa falas locais e valores fictícios de 500 tokens de entrada e 100 de saída por resposta. Não envia dados à OpenAI. A opção **17** mantém a simulação offline ao retomar, mesmo com uma chave configurada.

1. Escolha **23**. Informe **6** tentativas e cotação fictícia **5,50**. Cada tentativa reserva US$ 0,01, convertido para R$ 0,06 com arredondamento para cima.
2. Informe **0,12** para a sessão, **1,00** para a campanha e **1,00** para o mestre. Use nomes fictícios diferentes.
3. Escolha `1`, digite `rolar` e consulte `custo`. Restam R$ 0,06 na sessão. O aviso aparece quando sobra até 20% do limite ou no máximo uma reserva.
4. A segunda pessoa escolhe `2` e digita `rolar`. A sessão chega ao limite. A terceira ação e as seguintes usam apenas a narração local. Mesmo em modo local, as rolagens e o diário continuam disponíveis.

Os valores são fixados na criação. Informe até duas casas decimais e uma cotação positiva. Um limite zero desativa os envios. Cada pedido gera uma só reserva, considerada simultaneamente nos três limites. A campanha acumula as sessões, o teto de cada agente vale na campanha e o limite da sessão recomeça na sessão seguinte. O Farol tem uma sessão e usa somente o agente mestre. O painel visual está previsto na etapa 11.

As reservas são conservadoras e permanecem após uma resposta ou falha. O valor estimado pelos tokens aparece em separado. As estimativas usam a cotação informada, sem consulta externa. O terminal é compartilhado com quem está diante do computador. Na retomada de uma aventura antiga com IA, a primeira configuração em reais inclui as tentativas anteriores.

## Narração opcional da OpenAI

A opção **16** permanece offline mesmo com chave configurada. A opção **18** começa uma nova partida com IA. A API pode gerar cobrança. Use uma chave própria apenas em um computador de confiança, com autorização dos participantes. Nunca compartilhe a chave no chat, em capturas de tela, no repositório ou no menu da mesa.

Se a variável de ambiente `OPENAI_API_KEY` já existe, abra o programa nesse ambiente. No Windows, outra alternativa é abrir o PowerShell na pasta do jogo e executar o bloco abaixo. A chave é digitada em um campo oculto e a variável anterior é restaurada ao fechar a mesa.

~~~powershell
$anterior = $env:OPENAI_API_KEY
try {
    $segredo = Read-Host "Chave da API" -AsSecureString
    $env:OPENAI_API_KEY = [System.Net.NetworkCredential]::new("", $segredo).Password
    .\INICIAR.cmd
} finally {
    $env:OPENAI_API_KEY = $anterior
    if ($segredo) { $segredo.Dispose() }
}
~~~

A etapa 5B permanece adiada. A opção **18** usa a API real. Se decidir usá-la, defina de 1 a 6 tentativas, a cotação e os três limites em reais. Zero no número de tentativas cancela. Cada tentativa reserva um centavo de dólar do orçamento estimado. Para retomar uma aventura com saldo em **17**, confirme `IA` ou continue em `LOCAL`. Partidas originalmente offline permanecem offline.

- O programa envia à [Responses API](https://developers.openai.com/api/docs/guides/text) a cena fictícia, o papel do herói, a manobra, o texto da ação, o resultado oficial, o efeito anterior, a consequência atual e o título da próxima cena. A requisição usa `store: false`. Escreva apenas informações que possam ser compartilhadas. O campo da ação pode conter dados pessoais se você os digitar.
- O programa grava a rolagem antes de chamar a IA. Em caso de indisponibilidade, resposta inválida ou demora superior a 15 segundos, vale o texto local. Nenhuma tentativa é repetida automaticamente. O resultado oficial sempre prevalece sobre a prosa da IA, que pode conter erros.
- Cada pedido tem até 4.096 bytes de instruções e dados e até 240 tokens de saída. O programa verifica o limite de tentativas e os três saldos antes de enviar. O limite local não garante um teto na fatura do provedor. Com seis tentativas a reserva estimada é US$ 0,06. Uma falha também consome uma tentativa para prevenir cobranças duplicadas.
- A estimativa usa as contagens informadas pela API e as [tarifas de referência de GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) de US$ 0,75 e US$ 4,50 por milhão de tokens de entrada e saída, sem descontos de cache. Valores podem mudar. O total medido exclui tentativas sem contagem. Confira a cobrança efetiva no provedor.

## O que foi validado

A etapa 5A testou os três limites, o bloqueio antes do envio, a continuidade local e a restauração de saldos. Os testes automatizados exercitam as três cenas, os três finais, a reabertura, a repetição de pedidos, a pausa, a queda de rede e o limite de uso com respostas simuladas. Falta validar a qualidade das falas e a cobrança com uma conta real. A conexão com um servidor real do Discord, voz, sistemas completos de regras e interpretação aberta de qualquer ação ficam para outras entregas.
