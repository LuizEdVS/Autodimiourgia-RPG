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
      resolved:{users:{[guest]:{id:guest}}}}}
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
  assert.equal(send(host,'retomar').button,key)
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
  send(host,'retomar')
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
