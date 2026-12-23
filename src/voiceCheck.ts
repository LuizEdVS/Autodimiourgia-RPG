import { cache,decode,packets,packages,recognizer,synthesize,transcribe } from './speech.ts'

import { utterance } from './voice.ts'
import { DiscordVoice } from './voiceLink.ts'

export async function voiceCheck(prepare=false) {
  packages('@discordjs/voice')
  if(prepare) {
    const model=await recognizer(cache,true)
    await model.dispose()
  }
  const wire=new DiscordVoice('111111111111111111','222222222222222222')
  const sent:(string|null)[]=[]
  wire.event('GUILD_CREATE',{id:wire.guild,channels:[],voice_states:[]},packet=>{
    sent.push(packet.d.channel_id)
    return true
  })
  const channel='333333333333333333'
  wire.connect(channel,()=>{}).close()
  if(sent.length!==2||sent[0]!==channel||sent[1]!==null) throw Error('Adaptador indisponível.')
  console.log('Teste local. Gateway simulado, sem microfone nem chamada real.')
  const phrases=['Vou investigar a torre.','Eu tento convencer o vigia.','Eu examino as marcas da maré.']
  let exact=0
  const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L} ]/gu,'').trim()
  for(const [i,line] of phrases.entries()) {
    const start=Date.now()
    const raw=await synthesize(line+' Mestre, pode seguir.',undefined,i%2)
    const audio=decode([...packets(raw)])
    const elapsed=Date.now()-start
    const result=await transcribe(audio,new AbortController().signal)
    if(normalize(utterance(result))===normalize(line)) exact++
    console.log('Voz e Opus',elapsed,'ms · áudio',Math.round(audio.length/16),'ms · transcrição',Date.now()-start-elapsed,'ms')
    console.log(line,'→',result)
  }
  console.log('Ações reconhecidas sem troca de palavras',exact,'de',phrases.length)
  if(!exact) throw Error('Confira o modelo de voz.')
}

if(process.argv[1]===import.meta.filename) voiceCheck(process.argv.includes('--preparar')).catch(()=>{
  console.error('Voz indisponível. Confira o idioma pt-BR e as dependências em docs/VOZ.md. O texto continua disponível.')
  process.exitCode=1
})
