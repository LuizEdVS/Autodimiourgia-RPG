import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { PassThrough } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import { upgrade } from '../src/schema.ts'
import { DiscordTable,type Interaction } from '../src/discordTable.ts'
import { DiscordApi,message } from '../src/discordApi.ts'
import { Voice,utterance } from '../src/voice.ts'
import { capture,DiscordVoice } from '../src/voiceLink.ts'
import { budget,configure,simulateAudio } from '../src/budget.ts'

const app='111111111111111111',guild='222222222222222222',channel='333333333333333333'
const host='444444444444444444',friend='555555555555555555',outside='666666666666666666'
const call='777777777777777777',config={app,guild,channel,host,transcript:'888888888888888888'}
let seq=900000000000000000n
function event(user:string,name:string,values:Record<string,string>={}):Interaction {
  return {id:String(seq++),application_id:app,guild_id:guild,channel_id:channel,type:2,member:{user:{id:user}},
    data:{name:'mesa',type:1,options:[{name,type:1,options:Object.entries(values).map(([name,value])=>({name,value}))}],
    resolved:{users:{[friend]:{id:friend}}}}}
}
function setup(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  db.exec('PRAGMA user_version=1')
  upgrade(db,'',false)
  const table=new DiscordTable(db,config,()=>15)
  const wire=new DiscordVoice(guild,app)
  const heard:string[]=[],spoken:string[]=[]
  let phrase='Vou investigar a torre. Mestre, pode seguir.'
  let closed=0
  wire.connect=()=>({
    ready:()=>true,close:()=>{closed++},
    play:async b=>{spoken.push(b.toString())},
    listen:async who=>{heard.push(who);return [Buffer.of(1)]}
  })
  const voice=table.voice=new Voice(wire,host,{hear:async()=>phrase,say:async text=>Buffer.from(text)})
  t.after(()=>{voice.close();db.close()})
  const send=(user:string,name:string,values?:Record<string,string>)=>table.handle(event(user,name,values))
  const op=(opcao:string,who=host)=>send(who,'voz',{opcao})
  send(host,'abrir',{personagem:'Lua',parceiro:friend})
  send(friend,'entrar',{personagem:'Sol'})
  const move=(user_id:string,channel_id:string|null)=>wire.event('VOICE_STATE_UPDATE',{user_id,guild_id:guild,channel_id},()=>true)
  wire.event('GUILD_CREATE',{id:guild,channels:[{type:2,id:call}],voice_states:[host,friend,app].map(user_id=>({user_id,channel_id:call}))},()=>true)
  const join=()=>assert.match(op('entrar').content,/Conectando/)
  const listen=async(who=host)=>{
    const start=op('ouvir',who)
    assert.ok(start.after)
    start.after()
    await tick()
    return send(who,'revisar')
  }
  return {table,db,move,send,op,heard,spoken,join,listen,closed:()=>closed,say:(v:string)=>{phrase=v}}
}

test('só o anfitrião conecta, a chamada deve conter apenas participantes ativos',t=>{
  const {move,op,join,closed,heard}=setup(t)
  assert.ok(op('entrar',friend).private)
  move(outside,call)
  assert.ok(op('entrar').private)
  move(outside,null)
  join()
  move(friend,null)
  assert.ok(op('ouvir',friend).private)
  move(outside,call)
  assert.equal(closed(),1)
  assert.deepEqual(heard,[])
})

test('o aviso precede a escuta, cada conta revisa só a própria fala e a ação ainda precisa do dado',async t=>{
  const {table,db,join,op,send,heard}=setup(t)
  join()
  const start=op('ouvir')
  assert.equal(message(start).flags,0)
  assert.deepEqual(heard,[])
  assert.equal(op('ouvir',friend).after,undefined)
  start.after!()
  await tick()
  assert.deepEqual(heard,[host])
  const draft=send(host,'revisar')
  assert.equal(message(draft).flags,64)
  const codigo=draft.content.match(/código ([0-9a-f]{8})/)![1]
  assert.doesNotMatch(send(friend,'revisar').content,/investigar/)
  assert.doesNotMatch(send(host,'resumo').content,/Vou investigar/)
  assert.equal(db.prepare('SELECT * FROM eventos').get(),undefined)
  assert.equal(send(friend,'revisar',{usar:'fala',codigo}).copies,undefined)
  assert.equal(send(host,'revisar',{usar:'acao',codigo:'000'}).button,undefined)
  const request=send(host,'revisar',{usar:'acao',codigo})
  assert.ok(request.button)
  assert.equal(table.game.state(1).turno,0)
  assert.equal(send(host,'revisar',{usar:'acao',codigo}).button,undefined)
})

test('conversa casual, outro canal, bots e usuário sem vínculo não viram comandos',async t=>{
  const {table,join,listen,say,heard,send}=setup(t)
  for(const text of ['vamos falar depois','Mestre, pode seguir','Mestre pode seguir depois','Examino a torre']) assert.equal(utterance(text),'')
  assert.equal(utterance('Examino a torre. MESTRE, pode seguir!'),'Examino a torre')
  join()
  assert.ok(table.handle({...event(host,'voz',{opcao:'ouvir'}),channel_id:outside}).private)
  assert.ok(send(outside,'voz',{opcao:'ouvir'}).private)
  assert.ok(send(app,'voz',{opcao:'ouvir'}).private)
  say('Conversa sem comando final')
  const draft=await listen()
  assert.equal(message(draft).flags,64)
  assert.match(draft.content,/Não reconheci a frase final/)
  assert.equal(draft.copies,undefined)
  assert.equal(table.game.state(1).pending,undefined)
  assert.match(send(host,'revisar',{usar:'descartar'}).content,/descartado/)
  assert.deepEqual(heard,[host])
})

test('prazo, saída da chamada, pausa, interrupção e mudança de turno invalidam rascunhos',async t=>{
  const {join,move,listen,send,op,table}=setup(t)
  join()
  const now=Date.now()
  const clock=t.mock.method(Date,'now',()=>now)
  await listen()
  clock.mock.mockImplementation(()=>now+61000)
  assert.match(send(host,'revisar').content,/Sem rascunho/)
  await listen(friend)
  move(friend,null)
  move(friend,call)
  assert.match(send(friend,'revisar').content,/Sem rascunho/)
  await listen()
  send(host,'pausar')
  assert.ok(op('ouvir').private)
  send(host,'continuar')
  assert.match(send(host,'revisar').content,/Sem rascunho/)
  const stale=op('ouvir')
  op('parar')
  stale.after!()
  await tick()
  assert.match(send(host,'revisar').content,/Sem rascunho/)
  await listen()
  const key=send(host,'acao',{texto:'1'}).button!
  table.handle({...event(host,'dado'),type:3,data:{component_type:2,custom_id:key}})
  assert.match(send(host,'revisar').content,/Sem rascunho/)
})

test('só a publicação confirmada chega à transcrição e a narração não realimenta o ouvinte',async t=>{
  const {join,listen,send,op,spoken,heard}=setup(t)
  join()
  const draft=await listen(friend)
  const codigo=draft.content.match(/código ([0-9a-f]{8})/)![1]
  const output=send(friend,'revisar',{usar:'fala',codigo})
  assert.deepEqual(output.copies,[{channel:config.transcript,content:'Sol — Vou investigar a torre'}])
  op('narrar').after!()
  assert.equal(op('ouvir').after,undefined)
  await tick()
  assert.equal(spoken.length,1)
  assert.match(spoken[0],/cais sem sombra/)
  assert.deepEqual(heard,[friend])
  assert.equal(send(host,'ficha').after,undefined)
})

test('uma falha no aviso público não inicia nenhuma escuta',async t=>{
  const {join,table,heard,closed}=setup(t)
  join()
  const api=new DiscordApi(config,'simulado',async()=>new Response(null,{status:403}))
  await assert.rejects(api.respond(table,{...event(host,'voz',{opcao:'ouvir'}),token:'simulado'},()=>{}))
  assert.deepEqual(heard,[])
  assert.equal(closed(),1)
})

test('o fluxo para no silêncio, em 15 segundos ou ao revogar o consentimento',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const ac=new AbortController()
  const stream=new PassThrough()
  const data=capture(stream,ac.signal)
  stream.write(Buffer.from('opus'))
  t.mock.timers.tick(2100)
  assert.equal(stream.destroyed,false)
  stream.write(Buffer.from('final'))
  t.mock.timers.tick(3000)
  assert.equal((await data).length,2)
  assert.ok(stream.destroyed)
  const empty=capture(new PassThrough(),ac.signal)
  t.mock.timers.tick(15000)
  await assert.rejects(empty,/Não recebi áudio/)
  const other=new PassThrough()
  const cancelled=capture(other,ac.signal)
  ac.abort()
  await assert.rejects(cancelled)
  assert.ok(other.destroyed)
})

test('minutos simulados usam os tetos existentes, são idempotentes e preservam a ação por texto',t=>{
  const {db,send}=setup(t)
  configure(db,1,{campaign:100,session:95,exchange:500,simulation:true,agents:{mestre:100,transcricao:90,narracao:100}})
  assert.ok(simulateAudio(db,1,1,'transcricao','a',180,30))
  assert.ok(!simulateAudio(db,1,1,'transcricao','a',180,30))
  assert.ok(!simulateAudio(db,1,1,'transcricao','b',1,1))
  assert.ok(!simulateAudio(db,1,1,'narracao','c',60,6))
  assert.ok(simulateAudio(db,1,1,'narracao','d',30,10))
  assert.equal(budget(db,1,1,'narracao')!.available,0)
  assert.ok(send(host,'acao',{texto:'1'}).button)
})

test('romper a conexão elimina a autorização e o rascunho mesmo se o Gateway retornar',async t=>{
  const {join,table,listen,closed,op,send}=setup(t)
  join()
  await listen()
  const wire=table.voice!.wire
  wire.suspend()
  assert.equal(closed(),1)
  assert.ok(op('entrar').private)
  const packets:unknown[]=[]
  wire.event('RESUMED',{},packet=>{packets.push(packet);return true})
  assert.equal(packets.length,1)
  assert.equal(op('ouvir').after,undefined)
  assert.match(send(host,'revisar').content,/Sem rascunho/)
})

test('uma frase ambígua não propõe uma ação mesmo após confirmar o rascunho',async t=>{
  const {join,listen,send,say,table}=setup(t)
  join()
  say('Investigo ou ataco. Mestre, pode seguir!')
  const draft=await listen()
  const codigo=draft.content.match(/código ([0-9a-f]{8})/)![1]
  assert.match(send(host,'revisar',{usar:'acao',codigo}).content,/intenção principal/)
  assert.equal(table.game.state(1).pending,undefined)
})

test('fala do teste solo aceita pausas, pontuação e quebra de linha sem confundir negação',async t=>{
  const {join,listen,say}=setup(t)
  join()
  for(const line of ['Vou investigar a torre. Mestre, pode seguir.', 'Vou investigar a torre… Mestre — pode, seguir!”',
    'Vou investigar a torre!\nMESTRE: PODE\nSEGUIR']) {
    say(line)
    const preview=await listen()
    assert.match(preview.content,/“Vou investigar a torre”/)
    assert.doesNotMatch(preview.content,/Não reconheci/)
  }
  assert.equal(utterance('Vou investigar a torre. Mestre, não pode seguir.'),'')
  assert.equal(utterance('Vou investigar a torre. Mestre, pode seguir amanhã?'),'')
})

test('voz aceita prosseguir no final e mantém a ação privada até a confirmação',async t=>{
  const {join,listen,say,table}=setup(t)
  join()
  say('vou investigar a torre, mestre, pode prosseguir.')
  const preview=await listen()
  assert.match(preview.content,/“vou investigar a torre”/)
  assert.doesNotMatch(preview.content,/Não reconheci/)
  assert.equal(message(preview).flags,64)
  assert.equal(preview.copies,undefined)
  assert.equal(table.game.state(1).pending,undefined)
  for(const end of ['Mestre, não pode prosseguir.', 'Mestre, pode prosseguir depois.', 'Neste pode seguir.'])
    assert.equal(utterance('vou investigar a torre, '+end),'')
})

test('sem o final, o autor recupera o rascunho em privado e só o usa depois de confirmar',async t=>{
  const {join,listen,say,send,table}=setup(t)
  join()
  say('Vou investigar a torre.')
  const preview=await listen()
  assert.equal(message(preview).flags,64)
  assert.match(preview.content,/Não reconheci a frase final/)
  assert.match(preview.content,/Vou investigar a torre/)
  assert.equal(preview.copies,undefined)
  const codigo=preview.content.match(/código ([0-9a-f]{8})/)![1]
  assert.doesNotMatch(send(friend,'revisar').content,/Vou investigar/)
  assert.doesNotMatch(send(host,'resumo').content,/Vou investigar/)
  assert.equal(send(friend,'revisar',{usar:'acao',codigo}).button,undefined)
  assert.equal(table.game.state(1).pending,undefined)
  assert.ok(send(host,'revisar',{usar:'acao',codigo}).button)
  assert.equal(table.game.state(1).pending.pericia,'investigar')
  assert.equal(table.game.state(1).history.length,0)
})

test('corrigir em privado invalida o código anterior, sem publicar, executar ou estender o prazo',async t=>{
  const {join,listen,say,send,table}=setup(t)
  join()
  const now=Date.now()
  const clock=t.mock.method(Date,'now',()=>now)
  say('Vou investigar a porta. Mestre, pode sorrir.')
  const original=await listen()
  const codigo=original.content.match(/código ([0-9a-f]{8})/)![1]
  const ajuste='Vou investigar a torre.'
  assert.equal(send(host,'revisar',{usar:'fala',codigo,ajuste}).copies,undefined)
  assert.equal(send(host,'revisar',{usar:'acao',codigo,ajuste}).button,undefined)
  assert.doesNotMatch(send(friend,'revisar',{codigo,ajuste}).content,/torre/)
  assert.match(send(host,'revisar',{codigo,ajuste:'https://example.com'}).content,/inválido/)
  clock.mock.mockImplementation(()=>now+40000)
  const review=send(host,'revisar',{codigo,ajuste})
  assert.equal(message(review).flags,64)
  assert.match(review.content,/“Vou investigar a torre\.”/)
  const next=review.content.match(/código ([0-9a-f]{8})/)![1]
  assert.notEqual(codigo,next)
  assert.equal(send(host,'revisar',{usar:'acao',codigo}).button,undefined)
  assert.equal(table.game.state(1).pending,undefined)
  clock.mock.mockImplementation(()=>now+61000)
  assert.equal(send(host,'revisar',{usar:'acao',codigo:next}).button,undefined)
})

test('revisão separa ausência de palavras, só marcador, excesso de caracteres e conteúdo bloqueado',async t=>{
  const {join,listen,say,send}=setup(t)
  join()
  for(const [line,expected] of [['  ',/não reconheci palavras/],['Mestre, pode seguir.',/apenas/],
    ['a'.repeat(241)+' Mestre pode seguir',/241 caracteres/],['https://example.org',/privacidade/]] as const) {
    say(line)
    const response=await listen()
    assert.match(response.content,expected)
    assert.doesNotMatch(response.content,/example\.org|código [0-9a-f]{8}/)
    assert.equal(send(host,'revisar',{usar:'fala'}).copies,undefined)
  }
})
