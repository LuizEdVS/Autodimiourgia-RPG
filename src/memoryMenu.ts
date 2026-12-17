import { DatabaseSync } from 'node:sqlite'
import { Memories,subjects,feelings,speak } from './memories.ts'
import { Campaigns } from './campaigns.ts'

type Ask=(label:string)=>Promise<string>
type Choose=(rows:{[key:string]:unknown}[],label:string)=>Promise<number>

export async function memoryMenu(db:DatabaseSync,campaign:number,ask:Ask,choose:Choose) {
  const memory=new Memories(db,campaign)
  const option=async <T extends string>(label:string,options:readonly T[])=>{
    const index=Number(await ask(label+' · '+options.map((s,i)=>(i+1)+' '+s).join(' / ')))
    if (!Number.isInteger(index)||!options[index-1]) throw Error('Opção inválida.')
    return options[index-1]
  }
  const confidence=async()=>Number(await ask('Confiança de 0 a 100'))
  const share=async(label:string)=>(await option(label,['omitir','incluir']))==='incluir'
  const feeling=()=>option('Reação deste NPC',feelings)
  console.log('\nMemórias · Painel privado do operador. Não compartilhe esta tela.')
  for (;;) {
    console.log('1 Novo NPC   2 Percepção   3 Contar   4 Suspeitar   5 Lembranças e falas   0 Voltar')
    const command=await ask('Memórias')
    if(command==='0') return
    if(command==='1') {
      console.log('NPC cadastrado com ID',memory.create(await ask('Nome do NPC')))
      continue
    }
    const npc=await choose(memory.list(),command==='3'?'Quem conta':'NPC')
    if(command==='2') {
      const event=await choose(memory.eventsForAdmin(),'Fato da mesa ou do mestre')
      const assunto=await option('O que percebeu',subjects)
      const alvo=assunto==='desaparecimento'?'ninguém':await option('Reconheceu', ['ninguém','autor','grupo'] as const)
      const grupo=alvo==='grupo'?await ask('Grupo identificado'):undefined
      const pista=await ask('Só o sinal percebido, sem segredos ou nomes ocultos. Digite - se não houver')
      const confianca=await confidence()
      const sentimento=alvo==='ninguém'?'neutro':await feeling()
      memory.observe(npc,event,{assunto,alvo,grupo,pista:pista==='-'?'':pista,confianca,sentimento})
    } else if(command==='3') {
      const source=await choose(memory.indexForAdmin(npc),'Lembrança de origem')
      const to=await choose(memory.list().filter(row=>row.id!==npc),'Ouvinte')
      const identidade=await share('Identidade'),pista=await share('Pista')
      const confianca=await confidence()
      const info=memory.indexForAdmin(npc).find(row=>row.id===source)
      const sentimento=identidade && confianca>=70 && info?.certeza==='reconhecida'?await feeling():'neutro'
      memory.tell(npc,source,to,{identidade,pista,confianca,sentimento})
    } else if(command==='4') {
      const source=await choose(memory.indexForAdmin(npc),'Pista disponível')
      const suspect=await choose(new Campaigns(db).characters(campaign),'Suspeito')
      memory.deduce(npc,source,suspect,await confidence())
    } else if(command==='5') {
      const known=memory.perspective(npc)
      if(!known.length) console.log('Sem lembranças registradas.')
      else {
        console.table(known)
        if(!memory.alive(npc)) console.log('Arquivo histórico de NPC falecido.')
        else for(const row of known) console.log('“'+speak(row)+'”')
      }
    } else throw Error('Opção inválida.')
  }
}
