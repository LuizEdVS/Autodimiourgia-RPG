# Retomar e proteger a mesa

O programa salva cada ação confirmada no banco local. Uma cópia de segurança registra um instante de **todas as campanhas** desse banco. Quem tem acesso ao arquivo consegue ler também segredos do mestre. Mantenha a pasta fora do Git e de canais públicos.

## Voltar à partida

- No Farol, use **17** e selecione a aventura. Confira o resumo, a cena, quem joga e o teste em aberto. Se a sessão estiver pausada, digite `voltar`. Quando houver um teste pendente, digite `rolar`. Um resultado já registrado continua valendo.
- Durante a aventura, digite `resumo`. Para outra campanha, abra **2** e use **19**. A recapitulação reúne as três últimas ações públicas da sessão e indica onde continuar. Use **19 → 1** para consultar outra sessão ou **6** para o diário completo.
- Em **19 → 2**, a confirmação `PRIVADO` exibe os lembretes do mestre. Adicione um lembrete ou marque um como resolvido. Pendências abertas acompanham a campanha entre sessões. Use esse painel longe da transmissão de tela. A confirmação evita exibição acidental e não autentica pessoas.

## Criar uma cópia

Use **20** antes de trocar de versão. Guarde o caminho exibido. Se houve alterações, o programa também cria uma cópia ao sair pelo menu, ao sair do Farol ou ao concluir a aventura. Antes de abrir uma sessão ou temporada com **7**, o programa salva outra cópia do estado anterior. Se faltar espaço, verifique o aviso e use **20** de novo depois de liberar espaço.

O diretório privado `RPG IA/backups/mesa-…` guarda o arquivo SQLite e um manifesto com horário UTC, versão do programa, versão do banco e resumo SHA-256. O programa verifica a integridade do banco e as referências entre tabelas antes de listar a cópia. Não há exclusão automática de versões antigas.

Estas cópias abrangem fichas, itens, relações, lembranças, eventos, notas, pendências, cenas e testes salvos no banco. **Arquivos externos** como mapas, áudios, transcrições em arquivos, configurações e árvores HTML ficam de fora. Para proteger tudo contra perda do computador, feche o programa e guarde uma cópia da pasta privada completa em outro dispositivo seguro. Guarde também o código da versão usada.

## Restaurar sem substituir a mesa atual

1. Use **21** e escolha o número da cópia. A lista começa pela mais recente. Confira a data antes de selecionar.
2. Digite um caminho absoluto, sem aspas, para uma pasta nova ou vazia fora do Git, do programa e da pasta privada original. No Windows, um exemplo é `D:\\Mesa recuperada` se a unidade D existir.
3. Abra `Autodimiourgia RPG/INICIAR.cmd` dentro do destino. Confira o caminho do banco exibido na abertura. No Linux ou macOS, abra o terminal na nova pasta do programa e rode `node src/cli.ts mesa`.
4. Use **2** e **19** para comparar a última cena. Confira uma ficha, o diário e os vínculos familiares. Em uma partida do Farol, use **17**. A partida restaurada segue independente da original. Na versão 8, o orçamento e as reservas também voltam ao estado da cópia. Uma cópia antiga desconhece chamadas posteriores. Confira o extrato do provedor antes de usar uma API paga.

A restauração aceita pacotes v6, v7, v8, v9 e v10. O destino recebe uma cópia do programa de execução da instalação em uso e uma nova pasta irmã `RPG IA`. A instalação recuperada usa essa pasta mesmo se a variável `AUTODIMIOURGIA_DATA_DIR` apontar para o banco antigo. O marcador local `.restaurada.local.json` mantém essa separação. Arquivos de desenvolvimento e credenciais ficam fora da instalação recuperada.

Use apenas cópias de origem confiável. O SHA-256 detecta divergência entre banco e manifesto, mas alguém com acesso aos dois pode alterar ambos. Uma falha de disco durante a restauração pode deixar arquivos parciais no destino. Corrija a causa e tente em outra pasta vazia.

## Se o banco principal não abrir

Use uma instalação íntegra da versão compatível. Execute o comando abaixo no PowerShell dentro da pasta do programa. Substitua os caminhos pelos reais. O primeiro aponta para a pasta que contém `manifesto.json`. O segundo deve estar vazio.

~~~powershell
.\\INICIAR.cmd restaurar "D:\\Minhas cópias\\mesa-DATA-ID" "D:\\Mesa recuperada"
~~~

Com Node.js 24.12 ou superior disponível no terminal, também funciona `node src/cli.ts restaurar "<pasta da cópia>" "<destino vazio>"`. O comando funciona mesmo sem o banco original.

## Antes da migração de bancos v1 a v7

A primeira abertura com a versão 0.7.0-beta.7 em um banco anterior cria em `backups` um arquivo `antes-v10-…db` no formato anterior. O programa ensaia a migração em uma segunda cópia e compara os valores das colunas antigas. Só então aplica as mudanças ao banco em uma transação. Uma divergência interrompe a atualização.

O arquivo anterior é um banco para uso com a versão antiga. Para voltar a ela, instale aquela versão em outra pasta, com o programa fechado. Crie uma pasta irmã vazia `RPG IA`, copie para lá o arquivo anterior com o nome `autodimiourgia.db` e confirme que a configuração de dados aponta para essa nova pasta antes de abrir. A opção **21** lista somente os pacotes com manifesto.
