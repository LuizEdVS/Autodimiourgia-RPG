import { DatabaseSync } from 'node:sqlite'
import { upgrade } from './schema.ts'
import { DiscordTable,type Interaction } from './discordTable.ts'

// Roteiro sem rede, com IDs fictícios. O valor 14 só é injetado nesta demonstração.
export function discordDemo() {
  const db=new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA user_version=1')
    upgrade(db,'',false)
    const [app,guild,channel,host,guest]=['1','2','3','4','5'].map(n=>n.repeat(18))
    const table=new DiscordTable(db,{app,guild,channel,host},()=>14)
    let id=700000000000000000n
    function send(who:string,action:string,values:Record<string,string>={},button?:string) {
      const data:Interaction['data']=button?{component_type:2,custom_id:button}:{
        name:'mesa',type:1,options:[{name:action,type:1,options:Object.entries(values).map(([name,value])=>({name,value}))}],
        resolved:{users:{[guest]:{id:guest}}}
      }
      const reply=table.handle({id:String(id++),application_id:app,guild_id:guild,channel_id:channel,
        type:button?3:2,member:{user:{id:who}},data})
      console.log('\n'+(who===host?'Mar':'Sol')+' · '+(button?'[Rolar d20]':'/mesa '+action+' '+(values.texto??'')))
      console.log((reply.private?'Somente para quem clicou · ':'')+reply.content.replaceAll('**',''))
      return reply.button
    }
    console.log('SIMULAÇÃO LOCAL · Sem Discord ou API. Dado fixado em 14 para conferir as somas.')
    send(host,'abrir',{parceiro:guest,personagem:'Mar'})
    send(guest,'entrar',{personagem:'Sol'})
    const first=send(host,'acao',{texto:'Examino as marcas da maré'})
    send(guest,'dado',{},first)
    send(host,'dado',{},first)
    const second=send(guest,'acao',{texto:'Lanço uma corda'})
    send(guest,'dado',{},second)
    send(host,'historico')
    console.log('Fim da simulação. Nenhuma ficha foi salva.')
  } finally {db.close()}
}
