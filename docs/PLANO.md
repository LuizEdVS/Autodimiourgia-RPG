# Entregas previstas

1. **Concluída · Base local**. Diretórios separados, banco mínimo, Git local, auditoria do índice e duas cenas fictícias independentes.
2. **Concluída · Persistência**. Perfis, versões de regras, fichas de vida e inventário, cenas, sessões, temporadas, notas e eventos com chave por campanha.
3. **Concluída · Memória de NPCs**. Percepções registradas pelo operador, relatos seletivos, suspeitas e reações individuais. A demonstração com duas vilas usa regras locais.
4. **Concluída · Gerações**. Vínculos, árvores familiares privadas, envelhecimento, encontros com descendentes, nascimentos e morte natural opcional. A demonstração usa saltos para os anos 10 e 30.
5. **Em desenvolvimento** · [O Farol das Marés](FAROL.md) em dupla. Opções 16 e 17 para jogar e retomar, 18 para narração opcional com IA. Falta validar o provedor de IA real.
6. **Concluída · Retomada e recuperação**. Opções 19 a 21, histórico, pendências privadas, ensaio de migração v6 e [restauração em pasta vazia](RECUPERACAO.md).
7. **Em desenvolvimento** · [Bot do Discord](DISCORD.md) com comandos, botões por pedido, vínculo de fichas e canais opcionais. Falta uma partida em servidor real.
8. Voz com consentimento e alternativa por texto.
9. Troca de sistemas e histórias sem misturar mundos.
10. Relações, reputação, economia e passagem do tempo.
11. Interface visual, dados 3D e criação de sistemas.
12. Evolução por módulos e compatibilidade entre versões.

## Antes de cada atualização

Revisar contribuições, privacidade e testes numa cópia limpa. A escolha da licença continua pendente. Manter dados pessoais, instruções privadas e extensões locais fora do repositório. A atualização nunca deve substituir o diretório particular.

## Critério da etapa 05

Permitir que dois jogadores completem uma cena por texto com o mestre de IA. O jogador aciona a rolagem. Com dado de teste 14 e bônus 3, a narração usa o resultado 17. Repetir o pedido não sorteia novamente. Durante a pausa, conversas externas não viram ações.

A prévia 0.5.0-beta.2 passou nesses testes com um provedor simulado. O banco v5 preserva dados anteriores e cria uma cópia antes da migração.

## Etapa 05 · Para revisar depois

- [ ] **Validar a API real da OpenAI.** Jogar uma sessão com limite autorizado, conferir se a narração respeita as rolagens e comparar o consumo estimado com o painel do provedor.
- [x] **Interpretar ações livres no Farol.** A primeira versão reconhece verbos em português, pede esclarecimento em caso de ambiguidade e espera o jogador rolar. A interpretação é limitada às três perícias do Farol.

## Etapa 06 · Verificação da versão 0.6.0

- [x] Reabrir a mesa em pausa, manter o resultado anterior e preservar o pedido de dado em aberto.
- [x] Ensaiar a migração e recusar uma modificação indevida de ficha mesmo com a mesma contagem de registros.
- [x] Recuperar uma instalação em outra pasta sem depender do banco original. Conferir relações, ficha, inventário, pendências, notas e a reação de Rosa à carta.
- [x] Recusar cópia alterada, destino ocupado e pasta do Git.

O teste de restauração usa dados fictícios em Linux. O iniciador específico do Windows ainda precisa ser conferido nessa plataforma. A validação paga da etapa 05 permanece pendente.

## Etapa 07 · Prévia 0.7.0-beta.2

- [x] Simular duas contas, bloquear mensagens diretas e validar autor, campanha, sessão e pedido.
- [x] Rejeitar respostas atrasadas, cliques repetidos e tentativas de terceiros. Testar pausa e reinício.
- [x] Verificar isolamento da ficha e de notas, narração, histórico e envio explícito de falas.
- [x] Testar reconexão do Gateway e perda de resposta. Exercitar HTTP e WebSocket em rede local.
- [ ] Executar o roteiro do guia do Discord em um servidor autorizado com duas contas reais.
- [ ] Confirmar a execução dos testes do iniciador do Windows no GitHub Actions ou em um PC Windows.

A integração não requer a API paga da OpenAI. O teste com o provedor real permanece adiado por custo.
