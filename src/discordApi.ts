import { socketUrl } from './discordGateway.ts'
import { setTimeout as sleep } from 'node:timers/promises'
import { command,DiscordTable,hidden,validId,type Settings,type Interaction } from './discordTable.ts'

export type GatewayInteraction=Interaction & {token:string}
type Payload=ReturnType<DiscordTable['handle']>

export function configuration(env:NodeJS.ProcessEnv) {
  function id(name:string) {
    const value=env[name]?.trim()
    if(!validId(value)) throw Error('Configure '+name+' com o ID numérico do Discord.')
    return value
  }
  const optional=(name:string)=>env[name]?.trim()?id(name):undefined
  const token=env.DISCORD_TOKEN?.trim()
  if(!token||/\s/.test(token)) throw Error('Configure DISCORD_TOKEN no ambiente privado do bot.')
  const config:Settings={
    app:id('DISCORD_APP_ID'),guild:id('DISCORD_GUILD_ID'),channel:id('DISCORD_CHANNEL_ID'),host:id('DISCORD_HOST_ID'),
    dice:optional('DISCORD_DICE_ID'),narration:optional('DISCORD_NARRATION_ID'),transcript:optional('DISCORD_TRANSCRIPT_ID')
  }
  if(config.host===config.app) throw Error('Use o ID da sua conta como anfitrião, diferente do ID do bot.')
  const channels=[config.channel,config.dice,config.narration,config.transcript].filter(Boolean)
  if(new Set(channels).size!==channels.length) throw Error('Escolha canais distintos ou omita os opcionais.')
  return {config,token}
}

export function message(result:Payload) {
  return {
    content:result.content.slice(0,2000),allowed_mentions:{parse:[]},flags:result.private?64:0,
    components:result.button?[{type:1,components:[{type:2,style:1,label:'Rolar d20',custom_id:result.button}]}]:[]
  }
}

type Option={name:string,type:number,required?:boolean,max_length?:number,choices?:{name:string,value:string}[],options?:Option[]}
function sameOptions(expected:Option[],actual:unknown):boolean {
  if(!Array.isArray(actual)||actual.length!==expected.length) return false
  return expected.every(option=>{
    const field=actual.find(item=>item?.name===option.name)
    if(option.choices && (!Array.isArray(field?.choices)||field.choices.length!==option.choices.length||
      !option.choices.every(({name,value},i)=>field.choices[i]?.value===value&&field.choices[i]?.name===name))) return false
    return field?.type===option.type && !!field.required===!!option.required &&
      field.max_length===option.max_length && sameOptions(option.options??[],field.options??[])
  })
}

export class DiscordApi {
  #token:string
  #send:typeof fetch
  config:Settings
  constructor(config:Settings,token:string,send=fetch) {
    this.config=config
    this.#token=token
    this.#send=send
  }
  async #request(path:string,body?:unknown,callback=false):Promise<any> {
    const headers:Record<string,string>={
      'Content-Type':'application/json',
      'User-Agent':'DiscordBot (https://github.com/LuizEdVS/Autodimiourgia-RPG, 0.8.0-beta.2)'
    }
    if(!callback) headers.Authorization='Bot '+this.#token
    const deadline=Date.now()+(callback?2400:12000)
    for(let i=0;i<3;i++) {
      let response:Response
      try {
        response=await this.#send('https://discord.com/api/v10'+path,{
          method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,redirect:'error',
          signal:AbortSignal.timeout(Math.max(1,deadline-Date.now()))
        })
      } catch { throw Error('Falha de conexão com o Discord.') }
      if(response.status===429 && i<2) {
        const delay=Number((await response.json().catch(()=>null))?.retry_after)
        if(!Number.isFinite(delay)||delay<0||Date.now()+delay*1000>=deadline) break
        await sleep(Math.ceil(delay*1000))
        continue
      }
      if(!response.ok) throw Error('Discord respondeu HTTP '+response.status+'. Confira credenciais e permissões.')
      if(response.status===204) return
      try {return await response.json()} catch {throw Error('Resposta inesperada do Discord.')}
    }
    throw Error('O Discord limitou as solicitações. Aguarde e tente novamente.')
  }

  async #checkAccess() {
    const c=this.config
    const self=await this.#request('/users/@me')
    if(!self.bot||self.id!==c.app) throw Error('O token não corresponde ao bot configurado.')
    const channels=[['mesa',c.channel],['dados',c.dice],['narração',c.narration],['falas',c.transcript]] as const
    for(const [label,channel] of channels) {
      if(!channel) continue
      const data=await this.#request('/channels/'+channel).catch(()=>{
        throw Error('Canal de '+label+' inacessível. Confira o ID, a rede e a permissão de ver o canal.')
      })
      if(data?.guild_id!==c.guild||data?.id!==channel||!(channel===c.channel?[0,2]:[0]).includes(data.type))
        throw Error('Confira o servidor e o tipo do canal de '+label+'.')
    }
    return '/applications/'+c.app+'/guilds/'+c.guild+'/commands'
  }

  async inspect() {
    const path=await this.#checkAccess()
    const commands=await this.#request(path)
    if(!Array.isArray(commands)) throw Error('Não foi possível consultar os comandos do servidor.')
    const mesa=commands.find(item=>item?.type===1&&item.name==='mesa')
    const status=!mesa?'ausente':sameOptions(command.options,mesa.options)?'atual':'desatualizado'
    const gateway=await this.#request('/gateway/bot')
    if(typeof gateway?.url!=='string'||gateway.session_start_limit?.remaining===0)
      throw Error('O Gateway não está disponível para uma nova conexão.')
    socketUrl(gateway.url)
    return {status,url:gateway.url as string}
  }

  async prepare(register:boolean) {
    if(register) {
      const path=await this.#checkAccess()
      await this.#request(path,command)
      return
    }
    const {status,url}=await this.inspect()
    if(status!=='atual') throw Error('Comando /mesa '+status+'. Use registrar antes de iniciar.')
    return url
  }

  async respond(table:DiscordTable,event:GatewayInteraction,backup:()=>void) {
    if(!validId(event?.id)||event.application_id!==this.config.app||
      typeof event.token!=='string'||!event.token||event.token.length>512||/[\/\s?#]/.test(event.token)) return
    let result:Payload
    try { result=table.handle(event) }
    catch {result=hidden('Não foi possível concluir a ação. Confira /mesa cena antes de repetir.')}
    const path='/interactions/'+event.id+'/'+encodeURIComponent(event.token)+'/callback'
    try {
      await this.#request(path,{type:4,data:message(result)},true)
      result.after?.()
    } catch(error) {
      if(result.after) table.voice?.close()
      throw error
    } finally {
      if(result.backup) {
        try {backup()} catch {console.error('Cópia automática indisponível. Confira o armazenamento privado.')}
      }
    }
    for(const copy of result.copies??[]) {
      if(![this.config.dice,this.config.narration,this.config.transcript].includes(copy.channel)) continue
      try {
        await this.#request('/channels/'+copy.channel+'/messages',message({content:copy.content}))
      } catch {
        console.error('Falha na entrega ao canal opcional. Confira as permissões.')
        if(copy.channel===this.config.transcript) {
          await this.#request('/webhooks/'+this.config.app+'/'+encodeURIComponent(event.token),
            message(hidden('A fala não foi confirmada no canal de registro. Confira antes de reenviar.')),true)
        }
      }
    }
  }
}
