import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { upgrade } from '../src/schema.ts'
import { DiscordTable,command } from '../src/discordTable.ts'
import { configuration,DiscordApi,message,type GatewayInteraction } from '../src/discordApi.ts'
import { DiscordVoice } from '../src/voiceLink.ts'
import { gateway,socketUrl } from '../src/discordGateway.ts'

const env={
  DISCORD_TOKEN:'apenas-simulacao',DISCORD_APP_ID:'111111111111111111',
  DISCORD_GUILD_ID:'222222222222222222',DISCORD_CHANNEL_ID:'333333333333333333',
  DISCORD_HOST_ID:'444444444444444444',DISCORD_DICE_ID:'555555555555555555'
}
const {config,token}=configuration(env)
const guest='666666666666666666'
let id=710000000000000000n
function event(name:string,user=config.host,values:Record<string,string>={}):GatewayInteraction {
  return {id:String(id++),token:'interacao-ficticia',application_id:config.app,
    type:2,guild_id:config.guild,channel_id:config.channel,member:{user:{id:user}},
    data:{name:'mesa',type:1,options:[{type:1,name,options:Object.entries(values).map(([name,value])=>({name,value}))}],
      resolved:{users:{[guest]:{id:guest}}}}}
}
function fixture(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('PRAGMA user_version=1')
  upgrade(db,'',false)
  const table=new DiscordTable(db,config,()=>14)
  const open=()=>table.handle(event('abrir',config.host,{parceiro:guest,personagem:'Mar'}))
  const join=()=>table.handle(event('entrar',guest,{personagem:'Sol'}))
  return {db,table,open,join}
}

test('configuração recusa ID truncado, token ausente e canais repetidos',()=>{
  assert.throws(()=>configuration({...env,DISCORD_TOKEN:''}),/DISCORD_TOKEN/)
  assert.throws(()=>configuration({...env,DISCORD_APP_ID:'123'}),/APP_ID/)
  assert.throws(()=>configuration({...env,DISCORD_DICE_ID:config.channel}),/distintos/)
  for(const url of ['ws://gateway.discord.gg','wss://discord.gg.example.com','wss://user@gateway.discord.gg'])
    assert.throws(()=>socketUrl(url))
  assert.equal(socketUrl('wss://gateway.discord.gg'),'wss://gateway.discord.gg/?v=10&encoding=json')
})

test('pré-verificação confere identidade e servidor, registra só /mesa e respeita 429',async()=>{
  let requests=0,posts=0
  const send:typeof fetch=async(url,init)=>{
    const path=String(url)
    requests++
    if(requests===1) return Response.json({retry_after:0},{status:429})
    if(path.endsWith('/users/@me')) return Response.json({id:config.app,bot:true})
    if(path.includes('/channels/')) return Response.json({id:path.split('/').at(-1),type:path.endsWith(config.channel)?2:0,guild_id:config.guild})
    if(path.endsWith('/commands')) {
      if(init?.method==='POST') {
        posts++
        assert.deepEqual(JSON.parse(String(init.body)),command)
      }
      return Response.json([command])
    }
    return Response.json({url:'wss://gateway.discord.gg',session_start_limit:{remaining:1}})
  }
  const api=new DiscordApi(config,token,send)
  await api.prepare(true)
  assert.equal(await api.prepare(false),'wss://gateway.discord.gg')
  assert.equal(posts,1)
  const wrong=new DiscordApi(config,token,async url=>Response.json(String(url).includes('/users/')?
    {id:config.app,bot:true}:{id:config.channel,type:2,guild_id:guest}))
  await assert.rejects(wrong.prepare(true),/servidor/)
  await assert.rejects(new DiscordApi(config,token,async()=>Response.json({id:guest})).prepare(true),/token/)
})

test('o callback não envia o token do bot. Ficha efêmera, menções desativadas, botão limitado',async t=>{
  const {table,open,join}=fixture(t)
  open();join()
  const calls:{url:string,init:RequestInit}[]=[]
  const api=new DiscordApi(config,token,async(url,init)=>{
    calls.push({url:String(url),init:init!})
    return new Response(null,{status:204})
  })
  await api.respond(table,event('ficha'),()=>{})
  const first=JSON.parse(String(calls[0].init.body))
  assert.equal(first.type,4)
  assert.equal(first.data.flags,64)
  assert.deepEqual(first.data.allowed_mentions.parse,[])
  assert.doesNotMatch(JSON.stringify(calls),/apenas-simulacao/)
  await api.respond(table,event('acao',config.host,{texto:'Examino a espuma'}),()=>{})
  const btn=JSON.parse(String(calls[1].init.body)).data.components[0].components[0]
  assert.equal(btn.type,2)
  assert.ok(btn.custom_id.length<=100)
  const press={...event(''),type:3,data:{component_type:2,custom_id:btn.custom_id}}
  await api.respond(table,press,()=>{})
  assert.ok(calls[2].url.endsWith('/callback'))
  assert.ok(calls[3].url.endsWith('/channels/'+config.dice+'/messages'))
  assert.match(String(calls[3].init.body),/14 \+ 3 = 17/)
  assert.equal(message({content:'a'.repeat(2500)}).content.length,2000)
})

test('falha no callback mantém o resultado e a repetição não cria uma segunda rolagem',async t=>{
  const {table,open,join}=fixture(t)
  open();join()
  const key=table.handle(event('acao',config.host,{texto:'agir'})).button
  const api=new DiscordApi(config,token,async()=>{throw Error('informação que deve ficar oculta')})
  const press={...event(''),type:3,data:{component_type:2,custom_id:key}}
  await assert.rejects(api.respond(table,press,()=>{}),/^Error: Falha de conexão com o Discord\.$/)
  assert.equal(table.handle(press).private,true)
  assert.equal(table.game.game.journal(1).length,1)
  let backup=false
  await assert.rejects(api.respond(table,event('encerrar',config.host,{confirmacao:'ENCERRAR'}),()=>{backup=true}))
  assert.equal(backup,true)
})

class FakeSocket {
  sent:{op:number,d:any}[]=[]
  closed=false
  onmessage?:(ev:{data:string})=>void
  onclose?:(ev:{code:number})=>void
  send(data:string){this.sent.push(JSON.parse(data))}
  close(){this.closed=true}
  emit(payload:unknown){this.onmessage!({data:JSON.stringify(payload)})}
}
function sockets(t:TestContext,onEvent:(event:GatewayInteraction)=>Promise<void>,voice?:DiscordVoice) {
  t.mock.timers.enable({apis:['setTimeout']})
  t.mock.method(Math,'random',()=>0.5)
  const connections:FakeSocket[]=[]
  let fatal=0
  const close=gateway({token,url:'wss://gateway.discord.gg',onEvent,voice,onFatal:code=>{fatal=code},
    connect:url=>{
      assert.match(url,/discord\.gg\/\?v=10/)
      const fake=new FakeSocket()
      connections.push(fake)
      return fake as unknown as WebSocket
    }})
  t.after(close)
  return {connections,check:()=>fatal}
}
const hello={op:10,d:{heartbeat_interval:10000}}
const ready={op:0,t:'READY',s:11,d:{session_id:'sessao',resume_gateway_url:'wss://gateway-us-east1-b.discord.gg'}}

test('Gateway identifica sem intents privilegiadas, envia heartbeat e retoma na sequência certa',t=>{
  let received=0
  const {connections,check}=sockets(t,async()=>{received++})
  const first=connections[0]
  first.emit(hello)
  assert.equal(first.sent[0].op,2)
  assert.equal(first.sent[0].d.intents,0)
  first.emit(ready)
  first.emit({op:0,t:'MESSAGE_CREATE',s:12,d:{content:'conversa'}})
  first.emit({op:0,t:'INTERACTION_CREATE',s:13,d:event('ficha')})
  assert.equal(received,1)
  t.mock.timers.tick(5000)
  assert.deepEqual(first.sent.at(-1),{op:1,d:13})
  first.emit({op:11})
  first.emit({op:7})
  t.mock.timers.tick(6000)
  const second=connections[1]
  second.emit(hello)
  assert.deepEqual(second.sent[0],{op:6,d:{token,session_id:'sessao',seq:13}})
  second.emit({op:9,d:false})
  t.mock.timers.tick(12000)
  connections[2].emit(hello)
  assert.equal(connections[2].sent[0].op,2)
  connections[2].onclose!({code:4004})
  t.mock.timers.tick(65000)
  assert.equal(check(),4004)
  assert.equal(connections.length,3)
})

test('Gateway reconecta se não houver confirmação de heartbeat',t=>{
  const {connections}=sockets(t,async()=>{})
  connections[0].emit(hello)
  connections[0].emit(ready)
  t.mock.timers.tick(5000)
  t.mock.timers.tick(10000)
  assert.equal(connections[0].closed,true)
  t.mock.timers.tick(6000)
  assert.equal(connections.length,2)
})

test('Gateway e API juntos em rede local com WebSocket real, HTTP e banco temporário',{timeout:10000},async t=>{
  const {createServer}=await import('node:http')
  const {createHash}=await import('node:crypto')
  const {table,open,join}=fixture(t)
  open();join()
  const capture=Promise.withResolvers<{type:number,data:{content:string,components:unknown[]}}>()
  const server=createServer(async(req,res)=>{
    const chunks=[]
    for await(const chunk of req) chunks.push(chunk)
    res.writeHead(204).end()
    capture.resolve(JSON.parse(Buffer.concat(chunks).toString()))
  })
  const peers=new Set<import('node:stream').Duplex>()
  server.on('upgrade',(req,socket)=>{
    peers.add(socket)
    socket.on('error',()=>{})
    const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n')
    const send=(payload:unknown)=>{
      const body=Buffer.from(JSON.stringify(payload))
      const prefix=body.length<126?[129,body.length]:[129,126,body.length>>8,body.length&255]
      socket.write(Buffer.concat([Buffer.from(prefix),body]))
    }
    send(hello)
    socket.once('data',()=>{
      send(ready)
      send({op:0,t:'INTERACTION_CREATE',s:12,d:event('acao',config.host,{texto:'Procuro uma pista'})})
    })
  })
  await new Promise<void>((resolve,reject)=>{server.on('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const port=(server.address() as import('node:net').AddressInfo).port
  const api=new DiscordApi(config,token,(_url,init)=>fetch('http://127.0.0.1:'+port+'/callback',init))
  const stop=gateway({token,url:'wss://gateway.discord.gg',connect:()=>new WebSocket('ws://127.0.0.1:'+port),
    onEvent:e=>api.respond(table,e,()=>{}),onFatal:code=>capture.reject(Error(String(code)))})
  t.after(()=>{stop();for(const socket of peers) socket.destroy();server.closeAllConnections();server.close()})
  const reply=await capture.promise
  assert.equal(reply.type,4)
  assert.match(reply.data.content,/Teste de investigar/)
  assert.equal(reply.data.components.length,1)
  assert.equal(table.game.state(1).pending.dado,null)
})

test('demonstração sem rede e configuração ausente não criam um banco',async t=>{
  const {spawnSync}=await import('node:child_process')
  const {mkdtempSync,existsSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const {app}=await import('../src/storage.ts')
  const root=mkdtempSync(join(tmpdir(),'bot-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const env={...process.env,DISCORD_TOKEN:'',AUTODIMIOURGIA_DATA_DIR:join(root,'privado')}
  const run=(arg:string)=>spawnSync(process.execPath,['src/cli.ts',arg],{cwd:app,encoding:'utf8',env,timeout:5000})
  const demo=run('simular-discord')
  assert.equal(demo.status,0)
  assert.match(demo.stdout,/14 \+ 3 = 17/)
  assert.match(demo.stdout,/Aguarde sua vez/)
  for(const cmd of ['registrar','discord']){
    const result=run(cmd)
    assert.equal(result.status,1)
    assert.match(result.stderr,/DISCORD_TOKEN/)
  }
  assert.equal(existsSync(env.AUTODIMIOURGIA_DATA_DIR),false)
})

test('7C · proposta, consulta e aceite usam respostas efêmeras sem postagem nos canais',async t=>{
  const {table}=fixture(t)
  table.handle(event('abrir',config.host,{personagem:'Mar'}))
  const replies:string[]=[]
  const api=new DiscordApi(config,token,async(url,init)=>{
    assert.ok(String(url).endsWith('/callback'))
    const {data}=JSON.parse(String(init?.body))
    assert.equal(data.flags,64)
    replies.push(data.content)
    return new Response(null,{status:204})
  })
  const reply=(item:GatewayInteraction)=>api.respond(table,item,()=>{})
  await reply(event('especial',config.host,{jogador:guest,destino:'heroica',regra:'obrigatorio',saida:'fim'}))
  await reply(event('convite',guest))
  const codigo=replies[1].match(/codigo:([0-9a-f]{8})/)![1]
  await reply(event('aceitar',guest,{codigo}))
  assert.equal(replies.length,3)
  assert.match(replies[0],/morte do personagem/)
  assert.match(replies[2],/aceito/)
})

test('Gateway da voz usa apenas servidores e estados de voz, com isolamento por servidor',t=>{
  const wire=new DiscordVoice(config.guild,config.app)
  const ws=sockets(t,async()=>{},wire).connections[0]
  ws.emit(hello)
  assert.equal(ws.sent[0].d.intents,129)
  ws.emit(ready)
  ws.emit({op:0,t:'GUILD_CREATE',s:12,d:{id:config.guild,channels:[{type:2,id:guest}],voice_states:[]}})
  for(const guild_id of [guest,config.guild]) {
    ws.emit({op:0,t:'VOICE_STATE_UPDATE',s:13,d:{guild_id,user_id:config.host,channel_id:guest}})
    assert.equal(wire.locations.has(config.host),guild_id===config.guild)
  }
})
