import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { configuration,DiscordApi } from '../src/discordApi.ts'
import { command } from '../src/discordTable.ts'
import { guide,invite,terminalGuide } from '../src/discordSetup.ts'

const [app,guild,channel,host,dice]=['111111111111111111','222222222222222222','333333333333333333','444444444444444444','555555555555555555']
const token='token-ficticio-sem-valor'
const base=[app,guild,channel,host]
function simulate(answers:string[],commands:unknown[]=[command]) {
  const log:string[]=[],calls:string[]=[]
  let started=0,asked=0
  let forwarded:NodeJS.ProcessEnv|undefined
  const transport:typeof fetch=async(url,options)=>{
    const path=new URL(String(url)).pathname
    calls.push(options?.method+' '+path)
    if(path.endsWith('/users/@me')) return Response.json({id:app,bot:true})
    if(path.includes('/channels/')) return Response.json({id:path.split('/').at(-1),type:0,guild_id:guild})
    if(path.endsWith('/commands')) return Response.json(commands)
    if(path.endsWith('/gateway/bot')) return Response.json({url:'wss://gateway.discord.gg',session_start_limit:{remaining:2}})
    throw Error('Endereço não previsto')
  }
  const run=()=>guide(async(label,secret)=>{
    if(secret) asked++
    const value=answers.shift()
    assert.notEqual(value,undefined,label)
    if(value===token) assert.equal(secret,true)
    return value!
  },s=>log.push(s),async env=>{
    assert.equal(env.DISCORD_TOKEN,token)
    started++
    forwarded=env
  },transport)
  return {run,log,calls,result:()=>({asked,started,forwarded})}
}

test('convite restrito ao servidor, sem token, administrador, rede ou início automático',async()=>{
  const flow=simulate(['1',app,guild])
  await flow.run()
  const url=new URL(flow.log.find(line=>line.startsWith('https://'))!)
  assert.equal(url.origin,'https://discord.com')
  assert.equal(url.pathname,'/oauth2/authorize')
  assert.equal(url.searchParams.get('scope'),'bot applications.commands')
  assert.equal(url.searchParams.get('permissions'),'3072')
  assert.equal(url.searchParams.get('guild_id'),guild)
  assert.equal(url.searchParams.get('client_id'),app)
  assert.equal(url.searchParams.get('disable_guild_select'),'true')
  assert.throws(()=>invite(app,guild+'&permissions=8'))
  assert.equal(flow.result().asked+flow.result().started+flow.calls.length,0)
})

test('verificação só consulta e identifica /mesa ausente, incompleto ou atual',async()=>{
  const stale=structuredClone(command)
  stale.options[0].options[0].type=6
  const changed=structuredClone(command)
  changed.options.find(o=>o.name==='especial')!.options.find(o=>o.name==='destino')!.choices!.pop()
  const old=structuredClone(command)
  old.options.find(o=>o.name==='continuar')!.name='retomar'
  old.options.find(o=>o.name==='reingressar')!.name='retornar'
  assert.ok(!command.options.some(o=>['retomar','retornar'].includes(o.name)))
  for(const [label,entries] of [
    ['ausente',[]],['desatualizado',[old]],['desatualizado',[changed]],['desatualizado',[stale]],['desatualizado',[{...command,options:[]}]],
    ['atual',[{...command,options:command.options.slice().reverse()}]]
  ] as const) {
    const flow=simulate(['2',...base,'s','',dice,'',token],[...entries])
    await flow.run()
    assert.ok(flow.log.some(line=>line.includes('/mesa '+label)))
    assert.ok(flow.calls.every(call=>call.startsWith('GET ')))
    assert.ok(flow.calls.some(call=>call.endsWith(dice)))
    assert.equal(flow.result().started,0)
    assert.ok(!flow.log.join(' ').includes(token))
  }
})

test('registro só após confirmação e início independente sem novo registro',async()=>{
  for(const [mode,answer,count,started] of [['3','',0,0],['3','REGISTRAR',1,1],['4','',0,1]] as const) {
    const flow=simulate([mode,...base,'',token,answer])
    await flow.run()
    assert.equal(flow.calls.filter(path=>path.startsWith('POST ')).length,count)
    assert.equal(flow.result().started,started)
    assert.equal(flow.result().forwarded?.DISCORD_TOKEN,undefined)
    assert.ok(!flow.log.join(' ').includes(token))
  }
})

test('ID trocado ou canal repetido interrompe antes de solicitar o segredo',async()=>{
  for(const answers of [['2',app,guild,channel,app,''],['3',...base,'s',channel,'','']]) {
    const flow=simulate(answers)
    await assert.rejects(flow.run(),/anfitrião|distintos/)
    assert.equal(flow.result().asked+flow.calls.length,0)
  }
})

test('não inicia /mesa antigo e não expõe credenciais em erro de acesso',async()=>{
  const {config}=configuration({DISCORD_APP_ID:app,DISCORD_HOST_ID:host,DISCORD_TOKEN:token,DISCORD_CHANNEL_ID:channel,DISCORD_GUILD_ID:guild})
  const api=new DiscordApi(config,token,async url=>{
    if(String(url).includes('channels')) throw Error(token)
    return Response.json({id:app,bot:true})
  })
  await assert.rejects(api.inspect(),e=>e instanceof Error&&/inacessível/.test(e.message)&&!e.message.includes(token))
  const stale=new DiscordApi(config,token,async url=>{
    const path=String(url)
    if(path.includes('channels')) return Response.json({id:channel,guild_id:guild,type:2})
    if(path.includes('commands')) return Response.json([{type:1,name:'mesa'}])
    if(path.includes('gateway')) return Response.json({url:'wss://gateway.discord.gg'})
    return Response.json({id:app,bot:true})
  })
  await assert.rejects(stale.prepare(false),/desatualizado/)
})

test('terminal interativo oculta a digitação do token e volta a exibir os campos comuns',async()=>{
  const input=new PassThrough()
  let screen=''
  const result=terminalGuide(input,text=>{screen+=text},async ask=>{
    const secret=ask('Token',true)
    input.write(token+'\r')
    assert.equal(await secret,token)
    const normal=ask('Confirmação')
    input.write('CANCELAR\r')
    assert.equal(await normal,'CANCELAR')
  })
  await result
  input.end()
  assert.ok(!screen.includes(token))
  assert.match(screen,/CANCELAR/)
})
