import type { DiscordVoice } from './voiceLink.ts'
import type { GatewayInteraction } from './discordApi.ts'

export function socketUrl(url:string) {
  const endpoint=new URL(url)
  if(endpoint.protocol!=='wss:'||!/(^|\.)discord\.gg$/.test(endpoint.hostname)||
    endpoint.username||endpoint.password||endpoint.port) throw Error('Gateway inválido.')
  return endpoint.origin+'/?v=10&encoding=json'
}

type Options={
  voice?:DiscordVoice,
  token:string, url:string, onEvent:(event:GatewayInteraction)=>Promise<void>,
  onFatal:(code:number)=>void, connect?:(url:string)=>WebSocket
}

// A voz usa apenas servidor e estados de voz. Não assina mensagens ou presença.
export function gateway(options:Options) {
  const base=socketUrl(options.url)
  let resume=base,session='',sequence:number|null=null
  let retry=0,stopped=false,current:WebSocket|undefined
  let reconnect:ReturnType<typeof setTimeout>|undefined
  let clear=()=>{}
  function reset() { session='';sequence=null;resume=base }
  function schedule() {
    if(stopped) return
    if(++retry>8) {stopped=true;options.onFatal(0);return}
    reconnect=setTimeout(start,Math.min(60000,5500*2**(retry-1))+Math.random()*500)
  }
  function start() {
    if(stopped) return
    let ws:WebSocket
    try {ws=options.connect?options.connect(resume):new WebSocket(resume)}
    catch {schedule();return}
    current=ws
    let waiting=false,hello=false
    let beat:ReturnType<typeof setTimeout>|undefined
    const timeout=setTimeout(()=>again(),30000)
    clear=()=>{clearTimeout(timeout);clearTimeout(beat)}
    function finish(code:number) {
      if(current!==ws) return
      current=undefined
      options.voice?.suspend()
      clear()
      if(stopped) return
      if([4004,4010,4011,4012,4013,4014].includes(code)) {
        stopped=true
        options.onFatal(code)
        return
      }
      if([4003,4005,4007,4009].includes(code)) reset()
      schedule()
    }
    function again() {
      if(current!==ws) return
      finish(0)
      try {ws.close(4000,'reconnect')} catch {}
    }
    function send(op:number,d:unknown) {
      if(stopped||current!==ws) return false
      try {ws.send(JSON.stringify({op,d}));return true} catch {again();return false}
    }
    function heartbeat() {
      waiting=true
      send(1,sequence)
    }
    ws.onclose=e=>finish(e.code)
    ws.onerror=again
    ws.onmessage=e=>{
      if(current!==ws||stopped) return
      try {
        const {op,t,s,d}=JSON.parse(String(e.data))
        if(op===10&&!hello) {
          const ms=d.heartbeat_interval
          if(!Number.isSafeInteger(ms)||ms<1000||ms>300000) return again()
          hello=true
          const tick=()=>{
            if(current!==ws) return
            if(waiting) return again()
            heartbeat()
            if(current===ws) beat=setTimeout(tick,ms)
          }
          beat=setTimeout(tick,ms*Math.random())
          if(session && sequence!==null) send(6,{token:options.token,session_id:session,seq:sequence})
          else send(2,{token:options.token,intents:options.voice?129:0,properties:{os:process.platform,browser:'Autodimiourgia',device:'Autodimiourgia'}})
        } else if(op===11) waiting=false
        else if(op===1) heartbeat()
        else if(op===7) again()
        else if(op===9) {if(!d) reset();again()}
        else if(op===0&&hello) {
          if(Number.isSafeInteger(s)) sequence=s
          if(t==='READY') {
            resume=socketUrl(d.resume_gateway_url)
            session=d.session_id
          }
          if(t==='READY'||t==='RESUMED') {
            clearTimeout(timeout)
            retry=0
            console.log('Bot conectado. Use /mesa no canal configurado.')
          }
          if(options.voice&&session) options.voice.event(t,d,packet=>send(packet.op,packet.d))
          if(t==='INTERACTION_CREATE'&&session)
            void options.onEvent(d).catch(()=>console.error('Resposta não confirmada. Use /mesa cena ou /mesa historico.'))
        }
      } catch {again()}
    }
  }
  start()
  return ()=>{
    options.voice?.reset()
    stopped=true
    clearTimeout(reconnect)
    clear()
    current?.close(1000,'fim')
  }
}
