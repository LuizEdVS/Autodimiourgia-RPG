import { DatabaseSync } from 'node:sqlite'
import { backupControl } from './backups.ts'
import { configuration,DiscordApi } from './discordApi.ts'
import { gateway } from './discordGateway.ts'
import { DiscordTable } from './discordTable.ts'
import { initialize } from './storage.ts'

export async function discord(target:string,register:boolean,env=process.env) {
  const {token,config}=configuration(env)
  const api=new DiscordApi(config,token)
  const url=await api.prepare(register)
  if(register) {
    console.log('Comando /mesa registrado no servidor configurado.')
    return
  }
  const {file}=initialize(target)
  const db=new DatabaseSync(file)
  const table=new DiscordTable(db,config)
  const save=backupControl(db,file)
  let closing=false
  function stop() {
    if(closing) return
    closing=true
    disconnect()
    try {save()} catch {console.error('Verifique as cópias de segurança.');process.exitCode=1}
    finally {db.close()}
  }
  const disconnect=gateway({
    token,url:url!,
    onEvent:event=>api.respond(table,event,()=>{if(!closing)save()}),
    onFatal:code=>{
      console.error('Conexão encerrada. Verifique o bot, as permissões e a rede. Código',code)
      process.exitCode=1
      stop()
    }
  })
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
}
