# Entregas previstas

1. **Concluída · Base local**. Diretórios separados, banco mínimo, Git local, auditoria do índice e duas cenas fictícias independentes.
2. **Concluída · Persistência**. Perfis, versões de regras, fichas de vida e inventário, cenas, sessões, temporadas, notas e eventos com chave por campanha.
3. **Concluída · Memória de NPCs**. Percepções registradas pelo operador, relatos seletivos, suspeitas e reações individuais. A demonstração com duas vilas usa regras locais.
4. **Concluída · Gerações**. Vínculos, árvores familiares privadas, envelhecimento, encontros com descendentes, nascimentos e morte natural opcional. A demonstração usa saltos para os anos 10 e 30.
5. [O Farol das Marés](FAROL.md) em dupla.
   - **5A · Concluída** · Aventura local, simulação de IA e limites de consumo.
   - **5B · Adiada** · Validação da narração e da cobrança com a API real, somente após autorização.
   - **5C · Planejada** · Seleção de fornecedor, autorização e teto global em reais.
6. **Concluída · Retomada e recuperação**. Opções 19 a 21, histórico, pendências privadas, ensaio de migração v6 e [restauração em pasta vazia](RECUPERACAO.md).
7. **Em desenvolvimento** · [Bot do Discord](DISCORD.md) com comandos, botões por pedido, vínculo de fichas e canais opcionais. Solo e dupla validados no servidor. Falta o teste de quatro a seis pessoas.
8. Voz com consentimento, controle de custos de áudio e alternativa por texto.
9. Troca de sistemas e histórias sem misturar mundos.
10. Relações, reputação, economia e passagem do tempo.
11. Interface visual, painel financeiro, dados 3D e criação de sistemas.
12. Evolução por módulos e compatibilidade entre versões.

## Antes de cada atualização

Revisar contribuições, privacidade e testes numa cópia limpa. A escolha da licença continua pendente. Manter dados pessoais, instruções privadas e extensões locais fora do repositório. A atualização nunca deve substituir o diretório particular.

## Etapa 5A · Testes sem custo

Permitir que dois jogadores completem uma cena por texto com o mestre de IA. O jogador aciona a rolagem. Com dado de teste 14 e bônus 3, a narração usa o resultado 17. Repetir o pedido não sorteia novamente. Durante a pausa, conversas externas não viram ações.

A versão 0.7.0-beta.3 passou nos testes com respostas simuladas. A opção **23** permite [reproduzir o bloqueio sem usar a API](FAROL.md#simulação-do-orçamento). O banco v8 mantém reservas e limites após reiniciar ou restaurar a cópia.

- [x] **Otimizador de custos (função 30).** Antes do primeiro teste pago, simular limites em reais por sessão, campanha e agente. Avisar quando o saldo estiver baixo. Se a próxima chamada puder ultrapassar qualquer limite, bloqueá-la e oferecer a continuação local. Manter os totais ao reiniciar.
- [x] **Interpretar ações livres no Farol.** A primeira versão reconhece verbos em português, pede esclarecimento em caso de ambiguidade e espera o jogador rolar. A interpretação é limitada às três perícias do Farol.

## Etapa 5B · Validação paga adiada

- [ ] **Validar a API real da OpenAI.** Jogar uma sessão com limite autorizado, conferir se a narração respeita as rolagens e comparar o consumo estimado com o painel do provedor.

## Etapa 5C · Escolha do fornecedor de IA

**Planejada.** Preparar a integração com respostas simuladas, sem contratar serviços. Preservar o funcionamento local e manter a etapa 5B adiada.

- [ ] Separar as regras, fichas, memórias e rolagens da comunicação com cada fornecedor. Começar pelo adaptador da OpenAI. Cada agente só recebe os dados necessários.
- [ ] Deixar o uso externo desligado até o responsável escolher um fornecedor. Permitir no máximo um ativo por padrão. Manter os demais desligados, sem exigir cadastro ou chaves.
- [ ] Exigir autorização explícita para ativar ou trocar de fornecedor e para compartilhar dados. Em caso de falha, continuar localmente. Não encaminhar a ação a outra empresa automaticamente.
- [ ] Aplicar um limite global mensal em reais a todos os agentes, campanhas e fornecedores da instalação. Manter os limites da 5A e respeitar o menor saldo disponível. Trocar de fornecedor ou reiniciar não zera o consumo.
- [ ] **Teste sem custo** · Com R$ 9 de R$ 10 reservados no provedor A, trocar para B com confirmação. Uma tentativa estimada em R$ 2 deve ser bloqueada antes do envio. Sem autorização, nenhum dado deve chegar a B. A campanha deve preservar a ficha, o histórico e a vez.
- [ ] Avaliar outros fornecedores com uso real apenas mediante nova autorização. Mostrar o consumo consolidado no painel da etapa 11.

## Etapa 06 · Verificação da versão 0.6.0

- [x] Reabrir a mesa em pausa, manter o resultado anterior e preservar o pedido de dado em aberto.
- [x] Ensaiar a migração e recusar uma modificação indevida de ficha mesmo com a mesma contagem de registros.
- [x] Recuperar uma instalação em outra pasta sem depender do banco original. Conferir relações, ficha, inventário, pendências, notas e a reação de Rosa à carta.
- [x] Recusar cópia alterada, destino ocupado e pasta do Git.

O teste de restauração usa dados fictícios em Linux. O iniciador foi validado no Windows na etapa 07. A validação paga da etapa 5B permanece pendente.

## Etapa 7A · Discord em dupla

- [x] Oferecer o assistente `DISCORD.cmd` para gerar um convite, conferir o bot e os canais, detectar /mesa incompleto e registrar o comando com confirmação. Cobrir os caminhos com testes simulados sem expor o token.

- [x] Simular duas contas, bloquear mensagens diretas e validar autor, campanha, sessão e pedido.
- [x] Rejeitar respostas atrasadas, cliques repetidos e tentativas de terceiros. Testar pausa e reinício.
- [x] Verificar isolamento da ficha e de notas, narração, histórico e envio explícito de falas.
- [x] Testar reconexão do Gateway e perda de resposta. Exercitar HTTP e WebSocket em rede local.
- [x] Funcionamento da mesa em dupla confirmado pelo responsável no servidor de teste.
- [x] Confirmar a execução do iniciador no Windows pelo GitHub Actions. Após corrigir a limpeza dos bancos temporários, passaram 89 testes no Windows e 88 no Linux (um exclusivo do Windows).

A integração não requer a API paga da OpenAI. O teste com o provedor real permanece adiado por custo.

## Etapa 7B · Sistema multijogador dinâmico

**Versão 0.7.0-beta.6 · Solo validado no Discord · Teste com grupo maior pendente**

- [x] Abrir uma aventura solo ou escolher de 1 a 8 vagas, incluindo o anfitrião. A capacidade foi testada em simulação.
- [x] Reservar vagas, remover e readmitir participantes. A mesma conta recupera a ficha original, o inventário, o XP e os vínculos da campanha.
- [x] Registrar chegadas e saídas na história. Resumir efeitos públicos e a cena sem incluir falas, anotações privadas ou planos futuros.
- [x] Dar uma ação por ficha ativa em cada cena, adaptar dificuldade e dividir XP. Manter os testes resolvidos e a dificuldade de pedidos pendentes.
- [x] Simular aventura solo, crescimento de quatro para seis, saída, remoção, retorno após reabrir o banco, mesa cheia com oito e migração de uma dupla em pausa.
- [x] Validar o modo solo no Discord na beta.5. O teste confirmou pausa, retomada, ficha privada, rolagem, XP, resumo e histórico.
- [x] Na beta.6, adaptar perguntas, falas, consequências e XP ao número de pessoas ativas. Usar `/mesa continuar` após uma pausa e `/mesa reingressar` para voltar com a ficha. Preservar os acontecimentos já registrados.
- [ ] No servidor, atualizar `/mesa` e passar de quatro para seis contas. Conferir novos comandos, narração, permissões, saída e retorno após reinício, ficha privada, rolagens e resumo.

## Etapa 7C · Participações especiais e direção narrativa secreta

**Planejada** · Depende da gestão de participantes da 7B.

- [ ] Criar convites temporários. Em privado, o anfitrião e o convidado combinam a duração, o momento da saída e se o destino é obrigatório, provável ou evitável. Exigir o consentimento do convidado para um destino imposto ao personagem.
- [ ] Planejar morte heroica ou trágica, traição, revelação de um vilão, desaparecimento, sequestro, transformação, retorno em outra temporada ou passagem a NPC. Permitir também que as ações da mesa decidam o desfecho.
- [ ] Criar o agente Diretor Narrativo para coordenar com o Mestre, o Historiador e o agente de NPCs as pistas, os eventos secretos e as consequências. Manter o plano fora das mensagens, resumos e registros públicos.
- [ ] Distinguir pausa de fim de sessão. Ao concluir a participação, encerrar o acesso temporário e preservar o legado do personagem. Familiares, testemunhas e descendentes poderão reagir ao que souberem.
- [ ] **Teste de conclusão** · Combinar em privado uma participação de uma sessão com sacrifício heroico obrigatório no final. Pausar e retomar sem antecipar a cena. Verificar que o sacrifício ocorre uma única vez, que o grupo não recebe spoilers e que a sessão seguinte preserva as consequências. Repetir com destino evitável e confirmar que o convidado pode sobreviver.

## Etapa 08 · Voz e transcrição

- [ ] **Áudio e orçamento.** Se a mesa usar serviços pagos de voz, incluir transcrição e narração nos mesmos limites. Testar com minutos simulados e manter a opção por texto quando acabar o orçamento.

## Etapa 11 · Painel financeiro do RPG

- [ ] Criar um painel privado dentro do RPG para consultar os gastos e ajustar os limites por sessão, campanha e agente. Exibir o valor estimado em reais, o saldo de cada limite, a cotação usada e sua data. Separar estimativas de cobranças confirmadas.
- [ ] **Teste do painel** · Simular duas campanhas e dois agentes. Com R$ 10 de limite por sessão e R$ 9 já usados, bloquear uma chamada estimada em R$ 2 antes do envio. Conferir que a mesa segue localmente. Após reiniciar, verificar os saldos e garantir que uma chamada apareça uma única vez no total da campanha.
