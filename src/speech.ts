import { spawn,fork } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'

export const packages=createRequire(new URL('../voz/package.json',import.meta.url))
export const cache=join(import.meta.dirname,'..','voz','modelos')
const script=`$ErrorActionPreference='Stop'
$text=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]
$s=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
$voices=@([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object {$_.Language -eq 'pt-BR'})
if (!$voices.Count) {throw 'pt-BR'}
$s.Voice=$voices[([int][Console]::ReadLine() % $voices.Count)]
function Read-SpeechTask($op,$type) {
 $m=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'}|Select-Object -First 1
 $m.MakeGenericMethod($type).Invoke($null,@($op)).GetAwaiter().GetResult()
}
$stream=Read-SpeechTask ($s.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
$reader=[Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
$count=Read-SpeechTask ($reader.LoadAsync($stream.Size)) ([uint32])
$bytes=[byte[]]::new($count)
$reader.ReadBytes($bytes)
[Console]::WriteLine([Convert]::ToBase64String($bytes))`
// O texto é dado de entrada, nunca parte do comando. O áudio não sai no alto-falante local.
export function synthesize(text:string,signal?:AbortSignal,speaker=0):Promise<Buffer> {
  return new Promise((resolve,reject)=>{
    if(process.platform!=='win32'||!text.trim()||text.length>2000) return reject(Error('Voz indisponível.'))
    const exe=join(process.env.SystemRoot!,'System32','WindowsPowerShell','v1.0','powershell.exe')
    const child=spawn(exe,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],
      {windowsHide:true,signal,timeout:20000,stdio:['pipe','pipe','ignore'],env:{SystemRoot:process.env.SystemRoot,
        windir:process.env.windir,USERPROFILE:process.env.USERPROFILE,TEMP:process.env.TEMP,LOCALAPPDATA:process.env.LOCALAPPDATA}})
    const fail=()=>reject(Error('Voz do Windows indisponível.'))
    child.on('error',fail)
    child.stdin.on('error',fail)
    let out=''
    child.stdout.on('data',b=>{out+=b;if(out.length>12000000) child.kill()})
    child.on('close',status=>{
      if(status!==0||signal?.aborted) return fail()
      try {resolve(pcm(Buffer.from(out,'base64')))} catch {fail()}
    })
    child.stdin.end(Buffer.from(text).toString('base64')+'\n'+(speaker===1?'1':'0')+'\n')
  })
}

function pcm(wave:Buffer) {
  if(wave.toString('ascii',0,4)!=='RIFF'||wave.toString('ascii',8,12)!=='WAVE'||
    wave.readUInt16LE(20)!==1||wave.readUInt16LE(22)!==1||wave.readUInt16LE(34)!==16) throw Error()
  const rate=wave.readUInt32LE(24)
  for(let i=12;i+8<=wave.length;) {
    const size=wave.readUInt32LE(i+4)
    if(wave.toString('ascii',i,i+4)==='data'&&size>=2&&i+8+size<=wave.length&&rate>=8000&&rate<=48000) {
      const input=wave.subarray(i+8,i+8+size)
      if(rate===16000) return Buffer.from(input)
      const result=Buffer.alloc(2*Math.floor(size/2*16000/rate))
      for(let j=0;j<result.length/2;j++) result.writeInt16LE(input.readInt16LE(2*Math.floor(j*rate/16000)),2*j)
      return result
    }
    i+=8+size+(size%2)
  }
  throw Error()
}

export function* packets(audio:Buffer) {
  const Opus=packages('opusscript')
  const encoder=new Opus(16000,1,Opus.Application.VOIP)
  try {
    for(let i=0;i<audio.length;i+=640) {
      const frame=Buffer.alloc(640)
      audio.copy(frame,0,i,i+640)
      yield Buffer.from(encoder.encode(frame,320))
    }
  } finally {encoder.delete()}
}

// Somente mensagens fixas podem chegar à revisão privada.
export class SpeechError extends Error {}
export function decode(frames:Buffer[]) {
  const Opus=packages('opusscript')
  const decoder=new Opus(16000,1,Opus.Application.VOIP)
  const samples=new Float32Array(16000*15)
  let n=0
  try {
    for(const frame of frames) {
      const raw=decoder.decode(frame)
      if(n+raw.length/2>samples.length) throw new SpeechError('O áudio ultrapassou 15 segundos. Tente uma fala mais curta.')
      for(let i=0;i<raw.length;i+=2) samples[n++]=raw.readInt16LE(i)/32768
    }
    if(n<3200) throw new SpeechError('Chegou menos de 0,2 segundo de áudio. Aguarde o aviso e confira o microfone no Discord.')
    let peak=0
    for(let i=0;i<n;i++) peak=Math.max(peak,Math.abs(samples[i]))
    if(peak<0.001) throw new SpeechError('O áudio chegou quase mudo. Confira o microfone e o volume de entrada no Discord.')
    const gain=Math.min(8,0.7/peak)
    if(gain>1) for(let i=0;i<n;i++) samples[i]*=gain
    return samples.subarray(0,n)
  } finally {decoder.delete()}
}

export async function recognizer(cache:string,download=false) {
  const {pipeline,env}=packages('@huggingface/transformers')
  env.cacheDir=cache
  env.allowRemoteModels=download
  return pipeline('automatic-speech-recognition','onnx-community/whisper-base',
    {dtype:'q8',device:'cpu',local_files_only:!download})
}

// O motor nativo fica em outro processo. O bot permanece disponível se a inferência falhar.
if(process.argv[1]===import.meta.filename&&process.send) {
  process.once('message',async(audio:Float32Array)=>{
    try {
      const model=await recognizer(cache)
      const result=await model(audio,{language:'portuguese',task:'transcribe',max_new_tokens:110})
      await model.dispose()
      process.send!(result.text,()=>process.disconnect())
    } catch {process.exitCode=1;process.disconnect()}
  })
}
export function transcribe(audio:Float32Array,signal:AbortSignal):Promise<string> {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const worker=fork(import.meta.filename,[],{serialization:'advanced',execArgv:[],silent:true,
      env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,HOME:process.env.HOME,
        USERPROFILE:process.env.USERPROFILE,LOCALAPPDATA:process.env.LOCALAPPDATA}})
    const fail=()=>finish()
    const timer=setTimeout(fail,45000)
    let done=false
    function finish(result?:unknown) {
      if(done) return
      done=true
      signal.removeEventListener('abort',fail)
      clearTimeout(timer)
      if(typeof result==='string') resolve(result.trim())
      else {worker.kill();reject(Error('Transcrição indisponível.'))}
    }
    signal.addEventListener('abort',fail,{once:true})
    worker.once('error',fail).once('message',finish).once('exit',fail)
    worker.send(audio,error=>{if(error) fail()})
  })
}
