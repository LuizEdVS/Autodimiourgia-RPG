import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { configuration,DiscordApi } from './discordApi.ts'
import { validId } from './discordTable.ts'
import { discord } from './discord.ts'

export function invite(app:string,guild:string) {
  if(!validId(app)||!validId(guild)) throw Error('Confira os IDs da aplicação e do servidor.')
  const url=new URL('https://discord.com/oauth2/authorize')
  // Ver canal e enviar mensagens. Não solicita administrador nem acesso à voz.
  url.search=new URLSearchParams({
    client_id:app,scope:'bot applications.commands',permissions:String(1024+2048),
    integration_type:'0',guild_id:guild,disable_guild_select:'true'
  }).toString()
  return url.toString()
}

type Ask=(question:string,secret?:boolean)=>Promise<string>
type Start=(env:NodeJS.ProcessEnv)=>Promise<void>
export async function guide(ask:Ask,show:(text:string)=>void,start:Start,send=fetch) {
  show('Discord · O Farol das Marés · Sem API de IA')
  show('Crie um servidor para amigos e um canal de texto privado. Ative o modo desenvolvedor no Discord.')
  show('Crie o aplicativo em https://discord.com/developers/applications e habilite Guild Install.')
  show('1 Gerar convite do bot   2 Verificar sem publicar   3 Registrar e iniciar   4 Iniciar   0 Sair')
  const mode=await ask('Opção')
  if(mode==='0') return
  if(!['1','2','3','4'].includes(mode)) throw Error('Opção inválida.')
  const app=await ask('Application ID do aplicativo')
  const guild=await ask('ID do servidor de teste')
  const link=invite(app,guild)
  if(mode==='1') {
    show('Abra este link no navegador, confira o servidor e autorize a instalação do bot.')
    show(link)
    show('Em seguida, abra o assistente outra vez e escolha 2. Não compartilhe o token.')
    return
  }
  const env:NodeJS.ProcessEnv={DISCORD_APP_ID:app,DISCORD_GUILD_ID:guild,
    DISCORD_CHANNEL_ID:await ask('ID do canal da mesa'),
    DISCORD_HOST_ID:await ask('Seu ID de usuário, como anfitrião')}
  if((await ask('Usar canais extras? Digite S ou deixe em branco')).toUpperCase()==='S') {
    env.DISCORD_NARRATION_ID=await ask('ID de narração ou Enter')
    env.DISCORD_DICE_ID=await ask('ID de rolagens ou Enter')
    env.DISCORD_TRANSCRIPT_ID=await ask('ID de falas autorizadas ou Enter')
  }
  // Conferir os campos antes de solicitar o segredo. Não herdar canais de outra instalação.
  configuration({...env,DISCORD_TOKEN:'validacao-local'})
  show('O token fica só nesta execução. Cole o token da seção Bot no campo oculto e pressione Enter.')
  env.DISCORD_TOKEN=await ask('Token do bot',true)
  try {
    const {config,token}=configuration(env)
    const api=new DiscordApi(config,token,send)
    if(mode==='2') {
      const {status}=await api.inspect()
      show('Bot e canais conferidos. Gateway disponível. Comando /mesa '+status+'.')
      show(status==='atual'?'Use 4 para iniciar.':'Use 3 para registrar ou atualizar /mesa.')
      show('Verificação sem envio de mensagens. Teste a entrega e a privacidade com duas contas.')
      return
    }
    if(mode==='3') {
      show('Servidor '+guild+' · aplicativo '+app+' · criar ou atualizar somente /mesa.')
      if(await ask('Digite REGISTRAR para confirmar')!=='REGISTRAR') {
        show('Cancelado. Nenhum comando foi registrado.')
        return
      }
      await api.prepare(true)
      show('Registro de /mesa confirmado.')
    }
    await start(env)
  } finally {delete env.DISCORD_TOKEN}
}

export async function setupDiscord(target:string) {
  const input=process.stdin
  if(!input.isTTY||!process.stdout.isTTY) throw Error('Abra o assistente em um terminal interativo.')
  await terminalGuide(input,text=>process.stdout.write(text),(ask,close)=>
    guide(ask,console.log,async env=>{
      close()
      console.log('Conectando. Após a confirmação, use /mesa abrir no Discord. Ctrl+C encerra o bot.')
      await discord(target,false,env)
    }))
}

export async function terminalGuide(input:NodeJS.ReadableStream,write:(text:string)=>void,
  run:(ask:Ask,close:()=>void)=>Promise<void>) {
  let muted=false
  const output=new Writable({write(chunk,_encoding,done){
    if(!muted) write(String(chunk))
    done()
  }})
  const rl=createInterface({input,output,terminal:true,historySize:0})
  const cancel=new AbortController()
  rl.on('SIGINT',()=>cancel.abort())
  rl.on('close',()=>cancel.abort())
  const ask:Ask=async(label,secret=false)=>{
    if(secret) write(label+' > ')
    muted=secret
    try {
      return (await rl.question(secret?'':label+' > ',{signal:cancel.signal})).trim()
    } catch {throw Error('Assistente cancelado.')}
    finally {
      muted=false
      if(secret) write('\n')
    }
  }
  try {await run(ask,()=>rl.close())}
  finally {rl.close()}
}
