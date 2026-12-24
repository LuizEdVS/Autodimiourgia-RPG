import { Readable } from 'node:stream'
import { packages,packets,SpeechError } from './speech.ts'

export type Packet={op:number,d:any}
export type Send=(packet:Packet)=>boolean
export type AudioLink={
  ready:()=>boolean, close:()=>void, play:(pcm:Buffer,signal:AbortSignal)=>Promise<void>,
  listen:(user:string,signal:AbortSignal)=>Promise<Buffer[]>
}

export function capture(stream:Readable,signal:AbortSignal):Promise<Buffer[]> {
  return new Promise((resolve,reject)=>{
    let ended=false,quiet:ReturnType<typeof setTimeout>|undefined
    const frames:Buffer[]=[]
    const stop=()=>finish(false)
    const timer=setTimeout(()=>finish(true),15000)
    function finish(ok:boolean) {
      if(ended) return
      ended=true
      clearTimeout(timer)
      clearTimeout(quiet)
      signal.removeEventListener('abort',stop)
      stream.destroy()
      if(ok&&frames.length) resolve(frames)
      else {
        frames.length=0
        reject(ok?new SpeechError('Não recebi áudio da sua conta. Confira se está na chamada e com o microfone aberto.'):
          Error('Escuta interrompida.'))
      }
    }
    stream.on('error',stop).on('end',()=>finish(true)).on('close',stop)
    signal.addEventListener('abort',stop,{once:true})
    if(signal.aborted) return stop()
    stream.on('data',(b:Buffer)=>{
      if(ended) return
      if(!Buffer.isBuffer(b)||b.length>4096||frames.length>=1500) return stop()
      frames.push(Buffer.from(b))
      clearTimeout(quiet)
      quiet=setTimeout(()=>finish(true),3000)
    })
  })
}

// Adaptador do Gateway já autenticado. O transporte de voz é responsabilidade de @discordjs/voice.
export class DiscordVoice {
  guild:string
  bot:string
  locations=new Map<string,string>()
  channels=new Set<string>()
  #adapter:any
  #send?:Send
  changed=()=>{}
  suspended=false
  suspend() {
    this.suspended=true
    this.#send=undefined
    this.changed()
  }
  constructor(guild:string,bot:string) {this.guild=guild;this.bot=bot}
  reset() {
    this.locations.clear()
    this.channels.clear()
    this.changed()
  }
  event(type:string,data:any,send:Send) {
    if(type==='READY') return this.reset()
    if(type==='RESUMED') {
      this.suspended=false
      this.#send=send
      if(this.locations.has(this.bot)&&!this.#adapter)
        send({op:4,d:{guild_id:this.guild,channel_id:null,self_deaf:true,self_mute:true}})
      return
    }
    if(!data||(type==='GUILD_CREATE'||type==='GUILD_DELETE'?data.id:data.guild_id)!==this.guild) return
    this.#send=send
    if(type==='GUILD_DELETE') return this.reset()
    if(type==='GUILD_CREATE') {
      this.suspended=false
      this.reset()
      if(!Array.isArray(data.voice_states)||!Array.isArray(data.channels)) return
      for(const c of data.channels) if(c.type===2) this.channels.add(c.id)
      for(const v of data.voice_states) if(v.channel_id) this.locations.set(v.user_id,v.channel_id)
    } else if(type==='VOICE_STATE_UPDATE') {
      if(data.channel_id) this.locations.set(data.user_id,data.channel_id)
      else this.locations.delete(data.user_id)
      this.changed()
      if(data.user_id===this.bot) this.#adapter?.onVoiceStateUpdate(data)
    } else if(type==='VOICE_SERVER_UPDATE') this.#adapter?.onVoiceServerUpdate(data)
    else if(type==='CHANNEL_CREATE'&&data.type===2) this.channels.add(data.id)
    else if(type==='CHANNEL_DELETE') {this.channels.delete(data.id);this.changed()}
  }
  connect(channelId:string,lost:()=>void):AudioLink {
    const v=packages('@discordjs/voice')
    const connection=v.joinVoiceChannel({guildId:this.guild,channelId,selfDeaf:false,selfMute:false,
      adapterCreator:(adapter:any)=>{
        this.#adapter=adapter
        return {
          sendPayload:(payload:Packet)=>payload.op===4&&payload.d.guild_id===this.guild&&!!this.#send?.(payload),
          destroy:()=>{if(this.#adapter===adapter) this.#adapter=undefined}
        }
      }})
    const player=v.createAudioPlayer()
    const ready=()=>connection.state.status===v.VoiceConnectionStatus.Ready
    const timeout=setTimeout(()=>{if(!ready()) lost()},20000)
    connection.on('error',lost)
    connection.on('stateChange',(_:unknown,state:any)=>{
      if(state.status===v.VoiceConnectionStatus.Ready) clearTimeout(timeout)
      if(state.status===v.VoiceConnectionStatus.Disconnected) lost()
    })
    player.on('error',lost)
    connection.subscribe(player)
    return {
      ready,
      close() {
        clearTimeout(timeout)
        player.stop(true)
        if(connection.state.status!==v.VoiceConnectionStatus.Destroyed) connection.destroy()
      },
      listen(user,signal) {
        if(!ready()||signal.aborted) return Promise.reject(Error('Voz indisponível.'))
        return capture(connection.receiver.subscribe(user),signal)
      },
      play(pcm,signal) {
        return new Promise<void>((resolve,reject)=>{
          if(!ready()||signal.aborted) return reject(Error('Voz indisponível.'))
          const stream=Readable.from(packets(pcm))
          const idle=v.AudioPlayerStatus.Idle
          function cancel() {player.stop(true);stream.destroy();finish()}
          function finish() {
            clearTimeout(timer)
            signal.removeEventListener('abort',cancel)
            player.off(idle,finish)
            resolve()
          }
          const timer=setTimeout(cancel,Math.ceil(pcm.length/32)+8000)
          signal.addEventListener('abort',cancel,{once:true})
          player.once(idle,finish)
          try {player.play(v.createAudioResource(stream,{inputType:v.StreamType.Opus}))}
          catch(e) {reject(e);cancel()}
        })
      }
    }
  }
}
