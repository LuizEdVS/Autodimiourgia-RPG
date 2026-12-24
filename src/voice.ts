import { randomUUID } from 'node:crypto'
import { decode,synthesize,transcribe,SpeechError } from './speech.ts'
import { DiscordVoice,type AudioLink } from './voiceLink.ts'

export const operations=[
  ['entrar','Conectar o Mestre à minha chamada, sem escuta'],
  ['ouvir','Autorizo captar apenas a minha próxima fala por até 15 segundos'],
  ['parar','Interromper o áudio e apagar rascunhos'],
  ['estado','Consultar a conexão e a escuta'],
  ['narrar','Ler a cena pública atual'],
  ['sair','Desconectar o Mestre']
].map(([value,name])=>({name,value}))

type Draft={text:string,code:string,turn:string,expires:number,source:'voz'|'manual'|'ajuste'}
type Reply={content:string,private?:boolean,after?:()=>void}
const notice=(content:string):Reply=>({content,private:true})
const unavailable='Voz indisponível. Consulte /mesa voz com estado ou use /mesa acao por texto.'
// Só remove o marcador no fim. Não infere um comando a partir de palavras parecidas.
const ending=/(?:^|[\s\p{P}]+)mestre[\s\p{P}]+pode[\s\p{P}]+seguir[\s\p{P}]*$/iu
export function utterance(text:string) {
  return ending.test(text)?text.replace(ending,'').trim():''
}
const local={
  async hear(frames:Buffer[],signal:AbortSignal) {return transcribe(decode(frames),signal)},
  say:synthesize
}
export class Voice {
  wire:DiscordVoice
  #host:string
  #link?:AudioLink
  #channel=''
  #active=new Set<string>()
  #controller=new AbortController()
  #drafts=new Map<string,Draft>()
  #status=new Map<string,string>()
  #listener=''
  #speaking=false
  #ending=false
  #queue:string[]=[]
  #engine:typeof local
  #error=''
  #turn=''
  constructor(wire:DiscordVoice,host:string,engine=local) {
    this.wire=wire
    this.#host=host
    this.#engine=engine
    wire.changed=()=>{
      if(!this.#link) return
      const bot=wire.locations.get(wire.bot)
      if(!this.#allowed(this.#channel)||(bot&&bot!==this.#channel)||(!bot&&this.#link.ready())) this.close()
      else {
        for(const user of this.#drafts.keys()) if(!this.#present(user)) this.#drafts.delete(user)
        if(this.#listener&&!this.#present(this.#listener)) this.clear()
      }
    }
  }
  #present(user:string) {
    return user!==this.wire.bot&&this.#active.has(user)&&this.wire.locations.get(user)===this.#channel
  }
  #allowed(channel:string) {
    if(this.wire.suspended||!this.wire.channels.has(channel)||this.wire.locations.get(this.#host)!==channel) return false
    for(const [id,here] of this.wire.locations)
      if(here===channel&&id!==this.wire.bot&&!this.#active.has(id)) return false
    return true
  }
  sync(active:string[],turn:string) {
    this.#active=new Set(active)
    if(this.#turn!==turn) {
      this.#turn=turn
      this.#drafts.clear()
      this.#status.clear()
      if(this.#listener) this.clear()
    }
    this.wire.changed()
  }
  clear() {
    this.#controller.abort()
    this.#controller=new AbortController()
    this.#ending=false
    this.#queue=[]
    this.#speaking=false
    this.#listener=''
    this.#drafts.clear()
    this.#status.clear()
  }
  close() {
    const link=this.#link
    this.#link=undefined
    this.#channel=''
    this.clear()
    try {link?.close()} catch {}
  }
  control(op:string,user:string,name:string,scene:string,paused:boolean):Reply {
    if(op==='estado') return notice(this.#link?
      (this.#link.ready()?'Conectado. ':'Conectando. ')+(this.#listener?'Escuta solicitada.':'Escuta desligada.')+' '+this.#error:
      this.#error||'Desconectado. O anfitrião pode usar /mesa voz com entrar.')
    if(op==='parar') {
      this.clear()
      return {content:'Áudio interrompido. Rascunhos apagados. A mesa continua por texto.'}
    }
    if(op==='sair'&&user===this.#host) {this.close();return {content:'Mestre desconectado da voz.'}}
    if(paused) return notice('Mesa pausada. A voz está suspensa.')
    if(op==='entrar'&&user===this.#host) {
      if(this.#link) return notice('Já existe uma conexão de voz.')
      const channel=this.wire.locations.get(user)
      if(!channel||!this.#allowed(channel))
        return notice('Entre em uma chamada de voz comum apenas com jogadores ativos da mesa.')
      this.#channel=channel
      this.#error=''
      try {
        this.#link=this.wire.connect(channel,()=>{
          this.#error='Conexão de voz perdida. Confira as permissões e use /mesa voz com entrar.'
          this.close()
        })
      } catch {
        this.close()
        return notice('Não foi possível iniciar a voz. Confira PREPARAR_VOZ.cmd e as permissões.')
      }
      return {content:'Conectando o Mestre à chamada do anfitrião. Escuta desligada. Use /mesa voz com estado ou narrar.'}
    }
    if(!this.#link?.ready()||!this.#present(user)) return notice(unavailable)
    if(op==='narrar') return {content:'Solicitada a leitura da cena pública.',private:true,after:this.announce(scene)}
    if(op!=='ouvir') return notice('Operação indisponível para esta conta.')
    if(this.#listener||this.#speaking) return notice('Aguarde o fim do áudio atual ou use /mesa voz com parar.')
    const signal=this.#controller.signal
    const link=this.#link
    this.#listener=user
    this.#drafts.delete(user)
    this.#status.set(user,'Aguarde o fim da fala e a transcrição.')
    // A assinatura só começa após a entrega do aviso público.
    return {content:'Escuta autorizada por '+name+' por até 15 s. Termine com “Mestre, pode seguir”. Confira o rascunho privado com /mesa revisar, mesmo se o final falhar. Para cancelar, /mesa voz com parar.',
      after:()=>{if(!signal.aborted) void this.#hear(link,user,signal)}}
  }
  async #hear(link:AudioLink,user:string,signal:AbortSignal) {
    try {
      const frames=await link.listen(user,signal)
      signal.throwIfAborted()
      const raw=(await this.#engine.hear(frames,signal)).replace(/\s+/gu,' ').trim()
      signal.throwIfAborted()
      if(!this.#present(user)) return
      const marked=ending.test(raw)
      const text=marked?utterance(raw):raw
      if(!raw) this.#status.set(user,'Recebi áudio, mas não reconheci palavras. Confira o volume do microfone ou use texto.')
      else if(!text) this.#status.set(user,'Reconheci apenas “Mestre, pode seguir”. Diga a ação antes dessa frase.')
      else if(text.length>240) this.#status.set(user,'A transcrição tem '+text.length+' caracteres. O limite é 240. Divida a fala e tente novamente.')
      else {
        const code=randomUUID().slice(0,8)
        const expires=Date.now()+60000
        this.#drafts.set(user,{text,code,turn:this.#turn,expires,source:marked?'voz':'manual'})
        this.#status.delete(user)
        setTimeout(()=>{if(this.#drafts.get(user)?.expires===expires) this.#drafts.delete(user)},60000).unref()
      }
    } catch(error) {
      if(!signal.aborted) this.#status.set(user,error instanceof SpeechError?error.message:
        'Falha ao processar o áudio. Confira PREPARAR_VOZ.cmd ou use texto.')
    } finally {
      if(!signal.aborted) {this.#listener='';void this.#play()}
    }
  }
  review(user:string,use:string,code:string|undefined,clean:(value:unknown,max:number)=>string,edit?:string):
    Reply|{action:'acao'|'fala',text:string} {
    const d=this.#drafts.get(user)
    if(!d||d.expires<=Date.now()||d.turn!==this.#turn||!this.#present(user)) return notice(this.#status.get(user)??'Sem rascunho disponível.')
    if(use==='descartar') {this.#drafts.delete(user);return notice('Rascunho descartado.')}
    if(edit!==undefined) {
      if(use!=='ver'||d.code!==code) return notice('Para corrigir em privado, informe o código e o ajuste sem escolher ação ou fala.')
      const corrected=clean(edit,240)
      if(!corrected) return notice('Ajuste inválido. Use uma linha com até 240 caracteres, sem links ou credenciais.')
      d.text=corrected
      d.source='ajuste'
      d.code=randomUUID().slice(0,8)
    }
    const text=clean(d.text,240)
    if(!text) {
      this.#drafts.delete(user)
      return notice('Trecho bloqueado pelo filtro de privacidade. Use texto sem links ou credenciais.')
    }
    if(use==='ver') {
      const header=d.source==='manual'?'Não reconheci a frase final. Confira se a fala está completa.':
        d.source==='ajuste'?'Ajuste salvo em privado. Confira antes de usar.':'Confira o trecho.'
      const seconds=Math.ceil((d.expires-Date.now())/1000)
      return notice(header+'\n“'+text+'”\nEm /mesa revisar, use o código '+d.code+
        ' e escolha ação ou fala. A fala será publicada. Para corrigir, informe só o código e o campo ajuste.'+
        ' Para apagar, escolha descartar. Expira em '+seconds+' s.')
    }
    if((use!=='acao'&&use!=='fala')||code!==d.code) return notice('Confira o código em /mesa revisar.')
    this.#drafts.delete(user)
    return {action:use,text}
  }
  announce(text:string,end=false) {
    const signal=this.#controller.signal
    return ()=>{
      if(signal.aborted||!this.#link) return
      if(!this.#link.ready()) {if(end) this.close();return}
      if(end) this.#ending=true
      if(this.#queue.length>=3) this.#queue.shift()
      this.#queue.push(text)
      void this.#play()
    }
  }
  async #play() {
    if(this.#speaking||this.#listener) return
    const signal=this.#controller.signal
    this.#speaking=true
    try {
      while(!signal.aborted&&this.#link&&this.#queue.length) {
        const text=this.#queue.shift()!
        const pcm=await this.#engine.say(text,signal)
        signal.throwIfAborted()
        await this.#link.play(pcm,signal)
      }
    } catch {
      if(!signal.aborted) this.#error='Falha na narração. Use o texto da mesa.'
    } finally {
      if(!signal.aborted) {this.#speaking=false;if(this.#ending) this.close()}
    }
  }
}
