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
