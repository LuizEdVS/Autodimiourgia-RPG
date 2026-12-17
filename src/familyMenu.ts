import { DatabaseSync } from 'node:sqlite'
import { Generations,relations } from './generations.ts'
import { exportFamily } from './familyPage.ts'

type Ask=(label:string)=>Promise<string>
type NumberInput=(label:string)=>Promise<number>
type Choose=(rows:{[key:string]:unknown}[],label:string)=>Promise<number>

export async function familyMenu(db:DatabaseSync,campaign:number,ask:Ask,number:NumberInput,choose:Choose,directory:string) {
  const g=new Generations(db,campaign)
  const person=(label:string,all=false)=>choose(g.people().filter(p=>all||p.falecimento===null),label)
  const confirm=async(label:string)=>(await ask(label+' · digite SIM para confirmar')).toUpperCase()==='SIM'
  console.log('Painel privado. Crie NPCs na opção 13 e fichas na opção 4. Use os IDs deste painel.')
  for (;;) {
    const clock=g.clock()
    console.log('\nAno '+clock.year+' · Morte natural '+(clock.mortality?'ativada':'desativada'))
    console.log('1 Pessoas e vínculos   2 Idade e limite   3 Criar vínculo   4 Planejar nascimento')
    console.log('5 Morte natural   6 Avançar ano   7 Descendentes   8 Encontro   9 Histórico')
    console.log('10 Exportar árvore familiar privada em HTML   0 Voltar')
    const option=await ask('Famílias')
    if(option==='0') return
    if(option==='1') {
      console.table(g.people())
      console.table(g.links())
      console.table(g.births())
    } else if(option==='2') {
      const id=await person('Pessoa')
      const row=g.person(id)
      const age=row.idade??await number('Idade atual em anos')
      const limit=row.npc===null?0:await number('Idade-limite deste NPC, 0 para nenhuma')
      g.configure(id,age,limit===0?null:limit)
    } else if(option==='3') {
      const kind=relations[(await number(relations.map((v,i)=>String(i+1)+' '+v).join(' / ')))-1]
      if(!kind) throw Error('Vínculo inválido.')
      const family=kind==='filiação'||kind==='adoção'
      g.link(await person(family?'Responsável':'Primeira pessoa'),await person(family?'Filho ou filha':'Segunda pessoa'),kind)
    } else if(option==='4') {
      g.planBirth(await person('Responsável'),await ask('Nome do futuro NPC'),await number('Ano de nascimento na campanha'))
    } else if(option==='5') {
      if(await confirm(clock.mortality?'Desativar morte natural?':'Ativar morte natural para NPCs com limite?'))
        g.mortality(!clock.mortality)
    } else if(option==='6') {
      const year=await number('Ano de destino absoluto (o tempo não volta)')
      if(await confirm('Avançar até o ano '+year+' e processar os eventos?')) {
        const log=g.advanceTo(year)
        console.log(log.join('\n')||'Nenhum novo nascimento ou falecimento.')
      }
    } else if(option==='7') {
      console.table(g.descendants(await person('Ancestral',true)))
    } else if(option==='8') {
      const host=await choose(g.people().filter(p=>p.npc!==null&&p.falecimento===null),'NPC anfitrião')
      const result=g.encounter(host,await person('Visitante'),await ask('Sinal apresentado'),
        await confirm('O visitante apresentou carta de linhagem verificada?'))
      console.log(result.speech)
    } else if(option==='9') console.table(g.encounters())
    else if(option==='10') {
      const root=await person('Pessoa de origem',true)
      console.log('Abra no navegador:',exportFamily(g,root,directory))
    }
    else console.log('Selecione uma opção válida.')
  }
}
