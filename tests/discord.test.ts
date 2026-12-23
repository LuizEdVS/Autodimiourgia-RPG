import { Sessions } from '../src/sessions.ts'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as joinPath } from 'node:path'
import { legacyTable } from './legacyTable.ts'
import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { upgrade } from '../src/schema.ts'
import { DiscordTable,type Interaction } from '../src/discordTable.ts'

const app='111111111111111111',guild='222222222222222222',channel='333333333333333333'
const host='90071992547409921',guest='90071992547409922',other='90071992547409923'
const config={app,guild,channel,host,dice:'444444444444444444',narration:'555555555555555555',transcript:'666666666666666666'}
let seq=800000000000000000n
function event(user:string,action:string,values:Record<string,string>={}):Interaction {
  return {id:String(seq++),application_id:app,guild_id:guild,channel_id:channel,type:2,
    member:{user:{id:user}},data:{type:1,name:'mesa',options:[{name:action,type:1,
      options:Object.entries(values).map(([name,value])=>({name,value}))}],
      resolved:{users:{[guest]:{id:guest},[values.jogador]:{id:values.jogador}}}}}
}
function click(user:string,key:string):Interaction {
  return {...event(user,'dado'),type:3,data:{component_type:2,custom_id:key}}
}
function setup(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  db.exec('PRAGMA user_version=1')
  upgrade(db,'',false)
  t.after(()=>db.close())
  let dice=0
  const mesa=new DiscordTable(db,config,()=>{dice++;return 14})
  const send=(user:string,action:string,values?:Record<string,string>)=>mesa.handle(event(user,action,values))
  const start=()=>{
    assert.match(send(host,'abrir',{parceiro:guest,personagem:'Lua'}).content,/convidada/)
    assert.match(send(guest,'entrar',{personagem:'Sol'}).content,/cais sem sombra/)
  }
  return {db,mesa,send,start,count:()=>dice}
}

test('convite vincula duas contas distintas, nega bots, terceiros, DMs, outro servidor e outro canal',t=>{
  const {send,mesa,db}=setup(t)
  const values={parceiro:guest,personagem:'Lua'}
  for(const altered of [{guild_id:undefined},{channel_id:other},{application_id:other},{guild_id:other},
    {member:{user:{id:host,bot:true}}},{member:undefined}])
    assert.equal(mesa.handle({...event(host,'abrir',values),...altered}).private,true)
  assert.equal(send(other,'abrir',values).private,true)
  const bot=event(host,'abrir',values)
  bot.data.resolved!.users![guest].bot=true
  assert.equal(mesa.handle(bot).private,true)
  assert.equal(db.prepare('SELECT * FROM mesas_discord').get(),undefined)
  send(host,'abrir',values)
  assert.equal(send(other,'entrar',{personagem:'Invasor'}).private,true)
  assert.equal(send(host,'entrar',{personagem:'Outro'}).private,true)
  assert.equal(send(guest,'entrar',{personagem:'Lua'}).private,true)
  send(guest,'entrar',{personagem:'Sol'})
  assert.equal(send(host,'abrir',values).private,true)
  assert.equal(send(other,'cena').private,true)
  assert.equal(mesa.game.game.list().length,1)
  assert.equal(send(host,'ficha').private,true)
  assert.match(send(guest,'ficha').content,/Sol · Vida/)
})

test('botão confere autoria, campanha, sessão e pedido. Mesmo clique e duplo clique não repetem dano',t=>{
  const {start,send,mesa,count}=setup(t)
  start()
  const key=send(host,'acao',{texto:'Examino a maré'}).button!
  assert.ok(key.length<=100)
  for(const k of [key.replace('dado:1:1','dado:2:1'),key.replace('dado:1:1','dado:1:2'),key+'x'])
    assert.equal(mesa.handle(click(host,k)).private,true)
  assert.equal(mesa.handle(click(guest,key)).private,true)
  assert.equal(mesa.handle({...click(host,key),channel_id:other}).private,true)
  send(guest,'pausar')
  assert.equal(mesa.handle(click(host,key)).private,true)
  assert.equal(count(),0)
  assert.equal(send(host,'continuar').button,key)
  const first=click(host,key)
  const output=mesa.handle(first)
  assert.match(output.content,/14 \+ 3 = 17/)
  assert.equal(output.copies?.length,2)
  assert.equal(mesa.handle(first).private,true)
  assert.equal(mesa.handle(click(host,key)).private,true)
  assert.equal(count(),1)
  assert.equal(mesa.game.game.journal(1).length,1)
})

test('um pedido cancelado ou de partida encerrada não vale no novo turno nem após reiniciar',t=>{
  const {db,start,send,mesa}=setup(t)
  start()
  const key=send(host,'acao',{texto:'2'}).button!
  send(host,'corrigir')
  const key2=send(host,'acao',{texto:'1'}).button!
  assert.equal(mesa.handle(click(host,key)).private,true)
  assert.equal(send(guest,'encerrar',{confirmacao:'ENCERRAR'}).private,true)
  assert.equal(send(host,'encerrar',{confirmacao:'ENCERRAR'}).backup,true)
  start()
  const key3=send(host,'acao',{texto:'1'}).button!
  const fresh=new DiscordTable(db,config)
  assert.equal(fresh.handle(click(host,key2)).private,true)
  assert.equal(fresh.handle(event(host,'cena')).button,key3)
  assert.equal(fresh.game.game.journal(2).length,0)
})

test('só uma fala explícita é copiada. Dados, cena e histórico não expõem notas privadas',t=>{
  const {start,send,mesa}=setup(t)
  start()
  const actor=mesa.game.state(1).hero.id
  mesa.game.game.record({campanha:1,sessao:1,ator:actor,chave:'oculto',texto:'Segredo proibido',acesso:'mestre'})
  assert.equal(send(host,'acao',{texto:'Olho e ataco'}).button,undefined)
  assert.equal(send(host,'fala',{texto:'https://example.com'}).copies,undefined)
  send(host,'pausar')
  assert.equal(send(host,'fala',{texto:'intervalo'}).copies,undefined)
  send(host,'continuar')
  const speech=send(guest,'fala',{texto:'Olá @everyone'})
  assert.equal(speech.copies![0].channel,config.transcript)
  assert.doesNotMatch(speech.copies![0].content,/@/)
  const outputs=[]
  for(const user of [host,guest,host,guest,host,guest]) {
    outputs.push(send(user,'cena'))
    const action=send(user,'acao',{texto:'1 Uma pista pessoal'})
    assert.ok(action.button)
    const result=mesa.handle(click(user,action.button!))
    assert.equal(result.copies![0].channel,config.dice)
    assert.equal(result.copies![1].channel,config.narration)
    outputs.push(action,result)
  }
  assert.equal(outputs.at(-1)?.backup,true)
  const history=send(host,'historico')
  assert.equal(history.content.split('\n').length,6)
  assert.doesNotMatch(JSON.stringify([outputs,history]),/Segredo|pista pessoal|intervalo|proibido/)
  assert.equal(send(other,'historico').private,true)
})

test('uma falha de gravação não consome a interação nem o pedido',t=>{
  const {start,send,db,mesa}=setup(t)
  start()
  const press=click(host,send(host,'acao',{texto:'2'}).button!)
  db.exec("CREATE TRIGGER falha BEFORE UPDATE ON testes_farol BEGIN SELECT RAISE(ABORT,'cancelada'); END;")
  assert.throws(()=>mesa.handle(press),/cancelada/)
  assert.equal(mesa.game.state(1).turno,0)
  db.exec('DROP TRIGGER falha')
  assert.match(mesa.handle(press).content,/d20/)
})

test('50 partidas completas com botões fora de ordem, duplicados e dados extremos',t=>{
  const {db,send,start}=setup(t)
  let rolls=0
  const table=new DiscordTable(db,config,()=>++rolls%2?1:20)
  let previous=''
  for(let id=1;id<=50;id++) {
    start()
    for(const user of [host,guest,host,guest,host,guest]) {
      const {button}=send(user,'acao',{texto:'agir'})
      assert.ok(button)
      assert.equal(table.handle(click(user,previous)).private,true)
      const req=click(user,button)
      assert.match(table.handle(req).content,/d20/)
      assert.equal(table.handle(req).private,true)
      previous=button
    }
    assert.equal(table.game.game.journal(id).length,6)
    assert.deepEqual(table.game.state(id).heroes.map(h=>h.vida),[2,3])
  }
  assert.equal(rolls,300)
  assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok')
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined)
})

function group(t:TestContext,limit=8) {
  const {db,mesa,send}=setup(t)
  const ids=[host,guest,other,...Array.from({length:6},(_,i)=>String(90071992547409924n+BigInt(i)))]
  const invite=(i:number)=>send(host,'adicionar',{jogador:ids[i]})
  const join=(i:number)=>{
    assert.match(invite(i).content,/reservada/)
    const result=send(ids[i],'entrar',{personagem:'Mar'+i})
    assert.match(result.content,/chega ao grupo/)
    return result
  }
  const roll=(i:number)=>{
    const button=send(ids[i],'acao',{texto:'1'}).button
    assert.ok(button)
    const result=mesa.handle(click(ids[i],button))
    assert.match(result.content,/d20/)
    return result
  }
  assert.match(send(host,'abrir',{personagem:'Mar0',limite:String(limit)}).content,/Vez de Mar0/)
  return {db,mesa,send,ids,invite,join,roll}
}

test('solo encerra em três rolagens e os limites valem também para convites em aberto',t=>{
  const {send,invite,roll,mesa}=group(t,1)
  assert.match(invite(1).content,/lotada/)
  assert.equal(mesa.game.state(1).difficulty,11)
  roll(0)
  roll(0)
  assert.ok(roll(0).backup)
  assert.equal(mesa.game.state(1).heroes[0].xp,36)
  assert.equal(send(host,'historico').content.split('\n').length,3)
  for(const limite of ['0','9','1.2','-1','1']) {
    assert.ok(send(host,'abrir',{personagem:'Lua',parceiro:guest,limite}).private)
  }
})

test('quatro para seis, saída voluntária, expulsão, retorno e botão após reinício',t=>{
  const {db,mesa,send,ids,invite,join,roll}=group(t,6)
  for(let i=1;i<4;i++) join(i)
  for(let i=0;i<4;i++) roll(i)
  const before=mesa.game.state(1)
  assert.deepEqual(before.active.map(h=>h.xp),[3,3,3,3])
  const actor=before.active[1].id
  db.prepare('INSERT INTO itens VALUES (?,?,?)').run(actor,'Rosa',2)
  for(const acesso of ['mestre','individual'] as const)
    mesa.game.game.record({campanha:1,sessao:1,ator:actor,chave:acesso,texto:'NUNCA MOSTRAR',acesso})
  const pending=send(host,'acao',{texto:'1'})
  const arrival=join(4)
  assert.doesNotMatch(JSON.stringify(arrival),/NUNCA MOSTRAR/)
  assert.equal(arrival.button,pending.button)
  join(5)
  assert.match(invite(6).content,/lotada/)
  assert.equal(mesa.game.state(1).difficulty,before.difficulty)
  assert.equal(send(guest,'remover',{jogador:other}).private,true)
  assert.equal(send(guest,'adicionar',{jogador:ids[6]}).private,true)
  assert.equal(send(host,'sair').private,true)
  mesa.handle(click(host,pending.button!))
  assert.equal(mesa.game.state(1).difficulty,before.difficulty+1)
  const expired=send(guest,'acao',{texto:'2'}).button!
  assert.match(send(guest,'sair').content,/Vez de Mar2/)
  assert.ok(mesa.handle(click(guest,expired)).private)
  const waiting=send(other,'acao',{texto:'3'}).button!
  assert.match(send(host,'remover',{jogador:ids[4]}).content,/se afasta/)
  const folder=mkdtempSync(joinPath(tmpdir(),'grupo-'))
  const file=joinPath(folder,'mesa.db')
  db.prepare('VACUUM INTO ?').run(file)
  const reopened=new DatabaseSync(file)
  t.after(()=>{reopened.close();rmSync(folder,{recursive:true,force:true})})
  const fresh=new DiscordTable(reopened,config,()=>14)
  const run=(i:number,cmd:string,opts?:Record<string,string>)=>fresh.handle(event(ids[i],cmd,opts))
  assert.equal(reopened.prepare("SELECT count(*) AS total FROM eventos WHERE texto='NUNCA MOSTRAR'").get()?.total,2)
  assert.ok(run(4,'reingressar').private)
  assert.ok(run(4,'ficha').private)
  assert.doesNotMatch(run(4,'ficha').content,/Vida/)
  assert.match(run(1,'reingressar').content,/reencontra/)
  assert.match(run(1,'ficha').content,/XP 3/)
  assert.equal(reopened.prepare('SELECT quantidade FROM itens WHERE ficha=?').get(actor)?.quantidade,2)
  assert.equal(fresh.game.state(1).active[1].id,actor)
  assert.match(run(0,'adicionar',{jogador:ids[4]}).content,/reingressar/)
  assert.match(run(4,'reingressar').content,/reencontra/)
  assert.equal(run(2,'cena').button,waiting)
  assert.ok(fresh.handle(click(guest,expired)).private)
  assert.match(fresh.handle(click(other,waiting)).content,/Vez de Mar1/)
  assert.equal(fresh.game.state(1).history.length,6)
  assert.doesNotMatch(run(5,'resumo').content,/NUNCA MOSTRAR/)
  assert.equal(fresh.game.state(1).heroes.length,6)
})

test('oito jogadores completam as três cenas, com histórico paginado e sem crédito em dobro',t=>{
  const {join,roll,send,mesa,invite}=group(t)
  for(let i=1;i<8;i++) join(i)
  assert.match(invite(8).content,/lotada/)
  for(let j=0;j<3;j++) for(let i=0;i<8;i++) roll(i)
  const state=mesa.game.state(1)
  assert.equal(state.history.length,24)
  assert.ok(state.heroes.every(h=>h.xp===3))
  const last=send(host,'historico',{pagina:'2'}).content
  assert.ok(last.length<2000)
  assert.match(last,/Mar7 · investigar/)
  assert.match(last,/2\/2/)
})

test('retirar o último da vez conclui a cena uma única vez e bloqueia cliques antigos',t=>{
  const {join,send,roll,mesa,invite}=group(t,2)
  invite(2)
  assert.match(invite(1).content,/lotada/)
  send(host,'remover',{jogador:other})
  assert.ok(send(other,'entrar',{personagem:'Sol'}).private)
  join(1)
  for(let i=0;i<2;i++) {roll(0);roll(1)}
  roll(0)
  const key=send(guest,'acao',{texto:'1'}).button!
  const done=send(host,'remover',{jogador:guest})
  assert.ok(done.backup)
  assert.match(done.content,/Todos os barcos/)
  assert.ok(mesa.handle(click(guest,key)).private)
  assert.deepEqual(mesa.game.state(1).heroes.map(h=>h.xp),[24,12])
})

test('migração v8 preserva a dupla, os botões, o turno e a pausa',t=>{
  const {db,mesa,start,send}=setup(t)
  start()
  for(const user of [host,guest,host])
    mesa.handle(click(user,send(user,'acao',{texto:'1'}).button!))
  const key=send(guest,'acao',{texto:'2'}).button!
  send(host,'pausar')
  legacyTable(db)
  upgrade(db,'',false)
  assert.equal(mesa.game.state(1).etapa,1)
  assert.equal(send(host,'continuar').button,key)
  assert.ok(mesa.handle(click(host,key)).private)
  assert.match(mesa.handle(click(guest,key)).content,/A lente afogada/)
  assert.equal(mesa.game.state(1).turno,4)
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined)
})

test('solo usa singular nas três cenas, nas cópias, no resumo e na recompensa',t=>{
  const {send,mesa,roll}=group(t)
  assert.match(send(host,'cena').content,/Como você chega à torre/)
  assert.match(String(mesa.game.game.scene(1).descricao),/Como você chega à torre/)
  const first=roll(0)
  assert.match(first.content,/Você chega a tempo/)
  assert.match(first.content,/Como você passa/)
  assert.match(first.copies!.find(c=>c.channel===config.narration)!.content,/Você recebe 12 XP/)
  assert.match(send(host,'pausar').content,/\/mesa continuar/)
  assert.match(send(host,'continuar').content,/Como você passa/)
  const summary=send(host,'resumo')
  assert.ok(summary.private)
  assert.match(summary.content,/Você recebe 12 XP/)
  const second=roll(0)
  assert.match(second.content,/Aponte a luz para o mar!” O que você faz/)
  const last=roll(0)
  for(const result of [first,second,summary,last]) {
    assert.doesNotMatch(JSON.stringify(result),/vocês|apontem|o grupo|cada participante/i)
  }
  assert.match(last.content,/Você recebe 12 XP/)
})

test('falhas no solo usam singular e mantêm o dano do vigia',t=>{
  const {db}=setup(t)
  const mesa=new DiscordTable(db,config,()=>1)
  const opening=mesa.handle(event(host,'abrir',{personagem:'Luar'}))
  assert.match(opening.copies![0].content,/Como você chega à torre/)
  const fail=()=>mesa.handle(click(host,mesa.handle(event(host,'acao',{texto:'2'})).button!))
  assert.match(fail().content,/A maré empurra você/)
  assert.match(fail().content,/Você escapa pela escotilha/)
  assert.equal(mesa.game.state(1).hero.vida,2)
})

test('convites, saída e reingresso mudam a pergunta sem alterar a ação anterior',t=>{
  const {send,invite,roll,mesa}=group(t,2)
  invite(1)
  assert.match(send(host,'cena').content,/Como você chega/)
  roll(0)
  const previous=mesa.game.state(1).history[0]
  assert.match(send(guest,'entrar',{personagem:'Sol'}).content,/Como vocês passam/)
  const leave=send(guest,'sair')
  assert.match(leave.content,/\/mesa reingressar/)
  assert.match(leave.content,/Como você passa/)
  assert.doesNotMatch(leave.copies![0].content,/\/mesa/)
  assert.ok(send(guest,'continuar').private)
  assert.match(send(guest,'reingressar').content,/Como vocês passam/)
  assert.deepEqual(mesa.game.state(1).history[0],previous)
  roll(0)
  const next=roll(1)
  assert.match(next.content,/Cada participante ativo recebe 6 XP/)
  assert.match(next.content,/Apontem a luz para o mar!” O que vocês fazem/)
})

const proposal={jogador:guest,destino:'heroica',regra:'obrigatorio',saida:'fim'}
function codeFor(table:DiscordTable,user=guest) {
  const invite=table.handle(event(user,'convite'))
  assert.ok(invite.private)
  assert.equal(invite.copies,undefined)
  return invite.content.match(/codigo:([0-9a-f]{8})/)![1]
}
function special(t:TestContext,options:Record<string,string>={},die=14) {
  const {db}=setup(t)
  const table=new DiscordTable(db,config,()=>die)
  const send=(who:string,action:string,values?:Record<string,string>)=>table.handle(event(who,action,values))
  send(host,'abrir',{personagem:'Luz'})
  const offer=send(host,'especial',{...proposal,...options})
  assert.ok(offer.private)
  assert.equal(offer.copies,undefined)
  const codigo=codeFor(table)
  assert.ok(send(guest,'aceitar',{codigo}).private)
  const arrival=send(guest,'entrar',{personagem:'Eco'})
  assert.match(arrival.content,/chega ao grupo/)
  const roll=(who:string)=>table.handle(click(who,send(who,'acao',{texto:'1'}).button!))
  return {db,table,send,roll,arrival,codigo}
}

test('7C · só o convidado pode aceitar o acordo vigente e uma recusa libera a vaga',t=>{
  const {mesa,send,db}=setup(t)
  send(host,'abrir',{personagem:'Luz',limite:'2'})
  for(const changes of [{regra:'falsa'},{destino:'constructor'},{saida:'outra'},{jogador:host}])
    assert.ok(send(host,'especial',{...proposal,...changes}).private)
  assert.equal(db.prepare('SELECT * FROM participacoes').get(),undefined)
  send(host,'especial',proposal)
  const codigo=codeFor(mesa)
  assert.ok(send(guest,'entrar',{personagem:'Eco'}).private)
  assert.ok(send(other,'aceitar',{codigo}).private)
  assert.ok(send(host,'aceitar',{codigo}).private)
  assert.equal(mesa.game.state(1).heroes.length,1)
  assert.match(send(guest,'recusar').content,/liberada/)
  send(host,'especial',{...proposal,destino:'sumico'})
  assert.match(send(guest,'aceitar',{codigo}).content,/inválida/)
  assert.ok(send(guest,'entrar',{personagem:'Eco'}).private)
  assert.match(send(host,'remover',{jogador:guest}).content,/revogado/)
  assert.match(send(host,'adicionar',{jogador:other}).content,/reservada/)
})

test('7C · uma sessão, pausa e reinício sem spoilers, sacrifício único e legado na sessão seguinte',t=>{
  const {db,send,roll,arrival,codigo}=special(t)
  const visible=[arrival,send(host,'resumo'),send(guest,'ficha'),send(host,'grupo')]
  for(let i=0;i<2;i++) visible.push(roll(host),roll(guest))
  visible.push(roll(host))
  const button=send(guest,'acao',{texto:'2'}).button!
  visible.push(send(host,'pausar'))
  const folder=mkdtempSync(joinPath(tmpdir(),'convite-'))
  const file=joinPath(folder,'partida.db')
  db.prepare('VACUUM INTO ?').run(file)
  const copy=new DatabaseSync(file)
  t.after(()=>{copy.close();rmSync(folder,{recursive:true,force:true})})
  const fresh=new DiscordTable(copy,config,()=>14)
  assert.ok(fresh.handle(click(guest,button)).private)
  assert.equal(fresh.handle(event(host,'continuar')).button,button)
  visible.push(fresh.handle(event(host,'historico')),fresh.handle(event(host,'resumo')))
  const before=JSON.stringify([visible,fresh.game.game.journal(1),new Sessions(copy).summary(1)])
  assert.doesNotMatch(before,/sacrifício|morre|obrigatóri|cabo gasto|heroica/i)
  assert.ok(!before.includes(codigo))
  const last=click(guest,button)
  const final=fresh.handle(last)
  assert.ok(final.backup)
  assert.match(final.content,/Eco .*morre/)
  assert.doesNotMatch(JSON.stringify(final),/obrigatóri|cabo gasto|heroica/i)
  assert.ok(fresh.handle(last).private)
  assert.ok(fresh.handle(click(guest,button)).private)
  assert.ok(fresh.handle(event(guest,'historico')).private)
  assert.equal(fresh.game.state(1).active.length,1)
  const actor=fresh.game.state(1).heroes[1].id
  assert.match(fresh.handle(event(host,'resumo')).content,/Eco .*morre/)
  fresh.game.game.advance(1,1)
  const next=new Sessions(copy).summary(1)
  assert.match(next,/Eco .*morre/)
  assert.doesNotMatch(next,/cabo gasto|obrigatóri|sacrifício/i)
  assert.equal(fresh.game.game.sheet(1,actor).vida,0)
  assert.equal(copy.prepare('SELECT falecimento FROM pessoas WHERE ficha=?').get(actor)?.falecimento,0)
  assert.equal(fresh.game.game.journal(1).filter(row=>String(row.texto).includes('morre')).length,1)
  assert.equal(copy.prepare("SELECT count(*) AS n FROM lembrancas WHERE pessoa=? AND sentimento='gratidão'").get(actor)?.n,1)
  assert.equal(copy.prepare('PRAGMA foreign_key_check').get(),undefined)
})

test('7C · um sucesso evita o sacrifício no fim da sessão e preserva a vida',t=>{
  const {roll,table,db}=special(t,{regra:'evitavel'})
  for(let i=0;i<2;i++) { roll(host);roll(guest) }
  roll(host)
  assert.match(roll(guest).content,/Eco sobrevive/)
  assert.equal(table.game.state(1).heroes[1].vida,3)
  assert.equal(db.prepare('SELECT * FROM lembrancas').get(),undefined)
})

test('7C · uma cena termina, o acesso expira e o anfitrião segue sozinho',t=>{
  const {send,roll,table}=special(t,{saida:'cena',regra:'grupo'})
  roll(host)
  const end=roll(guest)
  assert.match(end.content,/Eco sobrevive/)
  assert.match(end.content,/Como você passa/)
  for(const cmd of ['ficha','historico','reingressar','entrar','cena','convite'])
    assert.ok(send(guest,cmd).private)
  assert.ok(send(host,'adicionar',{jogador:guest}).private)
  assert.equal(table.game.state(1).active.length,1)
  assert.equal(roll(host).button,undefined)
})

test('7C · o convite não aceito expira, e cancelar ou sair não encena o desfecho',t=>{
  const {send,roll,table,db}=special(t)
  send(host,'especial',{...proposal,jogador:other,saida:'cena'})
  const codigo=codeFor(table,other)
  assert.doesNotMatch(send(guest,'sair').content,/morre|reingressar/)
  roll(host)
  assert.ok(send(other,'aceitar',{codigo}).private)
  assert.equal(db.prepare("SELECT * FROM participantes_discord WHERE estado='convite'").get(),undefined)
  assert.match(send(host,'adicionar',{jogador:other}).content,/reservada/)
  assert.equal(table.game.state(1).heroes[1].vida,3)
})

test('7C · fechar antes da hora cancela o plano e preserva a ficha',t=>{
  const {send,db,table}=special(t)
  send(host,'pausar')
  assert.ok(send(host,'encerrar',{confirmacao:'ENCERRAR'}).backup)
  assert.equal(db.prepare('SELECT estado FROM participacoes').get()?.estado,'cancelada')
  assert.equal(table.game.state(1).heroes[1].vida,3)
  assert.doesNotMatch(JSON.stringify(table.game.game.journal(1)),/heroica|morre/)
})

test('7C · falha de gravação desfaz a rolagem, a morte e a recompensa em conjunto',t=>{
  const {send,db,table,roll}=special(t,{saida:'cena'})
  roll(host)
  const hit=click(guest,send(guest,'acao',{texto:'1'}).button!)
  db.exec("CREATE TRIGGER bloquear BEFORE INSERT ON lembrancas BEGIN SELECT RAISE(ABORT,'falha'); END")
  assert.throws(()=>table.handle(hit),/falha/)
  assert.equal(table.game.state(1).heroes[1].vida,3)
  assert.equal(table.game.state(1).heroes[1].xp,0)
  assert.equal(db.prepare('SELECT estado FROM participacoes').get()?.estado,'ativa')
  db.exec('DROP TRIGGER bloquear')
  assert.match(table.handle(hit).content,/Eco .*morre/)
  assert.equal(table.game.state(1).heroes[1].xp,6)
})

test('7C · os nove destinos geram consequências públicas, incluindo NPC e promessa de retorno',t=>{
  for(const destino of ['heroica','tragica','vilao','traicao','sequestro','mudanca','sumico','npc','retorno']) {
    const {roll,db,table}=special(t,{destino,saida:'vigia',regra:'provavel'})
    roll(host);roll(guest);roll(host)
    const output=roll(guest)
    assert.match(output.content,/Eco /)
    const plan=db.prepare('SELECT estado,evento,npc FROM participacoes').get()!
    assert.equal(plan.estado,'concluida')
    assert.ok(plan.evento)
    assert.equal(Boolean(plan.npc),destino==='npc')
    assert.equal(new Sessions(db).pending(1).length,destino==='retorno'?1:0)
    assert.equal(table.game.state(1).active.length,1)
  }
})

test('7C · migração da 7B mantém o pedido de dado em pausa e o reingresso normal',t=>{
  const {db,mesa,send,start}=setup(t)
  start()
  send(guest,'sair')
  const key=send(host,'acao',{texto:'1'}).button!
  send(host,'pausar')
  db.exec('DROP TABLE participacoes; PRAGMA user_version=9')
  upgrade(db,'',false)
  assert.equal(send(host,'continuar').button,key)
  assert.equal(send(guest,'reingressar').button,key)
  assert.match(mesa.handle(click(host,key)).content,/Vez de Sol/)
  assert.equal(db.prepare('SELECT * FROM participacoes').get(),undefined)
})

test('7C · capacidade máxima, planos independentes e saída provocada pelo último jogador da vez',t=>{
  const {join,ids,mesa,db,send,roll}=group(t,8)
  for(let i=1;i<=6;i++) {
    const who=ids[i]
    const destino=i%2?'heroica':'traicao'
    send(host,'especial',{...proposal,destino,jogador:who,saida:'cena'})
    send(who,'aceitar',{codigo:codeFor(mesa,who)})
    send(who,'entrar',{personagem:'Visitante '+i})
  }
  join(7)
  assert.match(send(host,'especial',{...proposal,jogador:ids[8]}).content,/lotada/)
  for(let i=0;i<7;i++) roll(i)
  send(host,'pausar')
  assert.match(send(ids[7],'sair').content,/continuar/)
  send(host,'continuar')
  const result=send(ids[7],'sair')
  assert.ok(result.content.length<2000)
  assert.match(result.content,/Como você passa/)
  assert.equal(mesa.game.state(1).active.length,1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM lembrancas').get()?.n,6)
  assert.equal(db.prepare('SELECT count(DISTINCT npc) AS n FROM lembrancas').get()?.n,1)
})

test('7C · limites do d20 e resultado coletivo dependem das ações resolvidas',t=>{
  for(const [regra,dado,alive] of [['provavel',17,false],['provavel',18,true],['evitavel',1,false],['grupo',1,false]] as const) {
    const {roll,table}=special(t,{regra,saida:'cena'},dado)
    roll(host);roll(guest)
    assert.equal(table.game.state(1).heroes[1].vida>0,alive)
  }
})
