import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { success,scenes,type Lighthouse } from './lighthouse.ts'
import { Memories } from './memories.ts'

// Rótulo e pista são exclusivos do acordo. Só a consequência entra na narrativa.
const endings={
  heroica:['Sacrifício heroico com morte do personagem','Um cabo gasto prende o barco ao cais.','segura o cabo até o último barco passar e morre ao salvar a tripulação.'],
  tragica:['Morte trágica','O sino vibra sob os seus pés.','morre quando o sino submerso despenca sobre a passagem.'],
  traicao:['Traição','O vigia espera um sinal.','entrega a rota de fuga ao vigia e foge pela névoa.'],
  vilao:['Revelação de vilão','Um selo na sua mão reage à luz.','revela que comandava o culto da lente e foge pelo canal.'],
  sumico:['Desaparecimento','Sua sombra aponta para o mar.','desaparece na névoa. Só ficam pegadas molhadas.'],
  sequestro:['Sequestro','Há remos silenciosos na neblina.','é levado por mascarados em um barco sem luz.'],
  mudanca:['Transformação','Há sal cristalizado nos seus dedos.','se transforma em uma ave de sal e parte para o horizonte.'],
  retorno:['Retorno em outra temporada','Uma carta traz o selo da próxima maré.','parte em busca da frota perdida e promete voltar em outra temporada.'],
  npc:['Passagem a NPC','Iara precisa de alguém que conheça a enseada.','fica na enseada para guiar os barcos de Iara.']
} as const
const rules={
  obrigatorio:'Obrigatório mesmo com sucesso nos dados.',
  provavel:'Provável. Só um 18 ou mais no d20 natural da última ação evita o destino.',
  evitavel:'Evitável. Um sucesso na última ação da cena evita o destino.',
  grupo:'Decisão coletiva. O destino é evitado se pelo menos metade dos testes da cena tiver sucesso.'
}
const times={cena:'Fim da cena atual',vigia:'Fim da cena do vigia',fim:'Fim da sessão do Farol'}
const choices=(entries:Record<string,string|readonly string[]>)=>
  Object.entries(entries).map(([value,label])=>({name:typeof label==='string'?label:label[0],value}))
export const directions=[
  {name:'destino',description:'Destino proposto',choices:choices(endings)},
  {name:'regra',description:'Como decidir a saída',choices:choices(rules)},
  {name:'saida',description:'Até quando participar',choices:choices(times)}
].map(field=>({...field,required:true,type:3}))

type Plan={
  usuario:string,codigo:string,destino:keyof typeof endings,regra:keyof typeof rules,saida:number,
  estado:'proposta'|'aceita'|'ativa'|'concluida'|'cancelada'
}
type State=ReturnType<Lighthouse['state']>
function avoided(plan:Plan,actor:number,state:State) {
  const rolls=state.history.filter(r=>r.etapa===plan.saida-1)
  const last=rolls.find(r=>r.ficha===actor)
  if(!last||last.dado===null) throw Error('Falta o teste do convidado.')
  switch(plan.regra) {
    case 'obrigatorio':return false
    case 'provavel':return last.dado>=18
    case 'evitavel':return success(last)
    case 'grupo':return rolls.filter(success).length*2>=rolls.length
  }
}

// Todas as alterações fazem parte da transação da interação do Discord.
export class Director {
  db:DatabaseSync
  room:number
  constructor(db:DatabaseSync,room:number) {
    this.db=db
    this.room=room
  }
  plan(user:string) {
    return this.db.prepare('SELECT * FROM participacoes WHERE mesa=? AND usuario=?').get(this.room,user) as Plan|undefined
  }
  propose(user:string,stage:number,value:(key:string)=>string|undefined) {
    const destination=value('destino'),rule=value('regra'),when=value('saida')
    if(!destination||!rule||!when||!Object.hasOwn(endings,destination)||!Object.hasOwn(rules,rule)||!Object.hasOwn(times,when))
      return 'Selecione um destino, uma regra e um momento de saída.'
    const end=when==='cena'?stage+1:when==='vigia'?2:3
    if(end<=stage) return 'Essa cena já terminou.'
    const code=randomUUID().slice(0,8)
    this.db.prepare(`INSERT INTO participantes_discord VALUES (?,?,NULL,'convite')
      ON CONFLICT(mesa,usuario) DO UPDATE SET estado='convite' WHERE ficha IS NULL`).run(this.room,user)
    this.db.prepare('INSERT INTO participacoes(mesa,usuario,codigo,destino,regra,saida) VALUES (?,?,?,?,?,?)')
      .run(this.room,user,code,destination,rule,end)
    return this.describe(this.plan(user)!,true)
  }
  describe(p:Plan,host:boolean) {
    const [destination,clue]=endings[p.destino]
    const details=destination+' · '+rules[p.regra]+'\nSaída após '+scenes[p.saida-1].title+
      (p.saida===3?' (fim da sessão).':'.')+' O acesso termina mesmo se sobreviver.\nPista privada · '+clue
    if(host) return details+'\nAvise em particular para usar /mesa convite. Situação · '+p.estado+'.'
    if(p.estado==='ativa') return details+'\nUse /mesa sair para cancelar a participação antes do desfecho.'
    if(p.estado==='aceita') return details+'\nUse /mesa entrar ou /mesa recusar.'
    return details+'\nSe concordar, use /mesa aceitar codigo:'+p.codigo+'. Para recusar, use /mesa recusar.'
  }
  accept(user:string,code:string|undefined) {
    if(!code||!this.db.prepare("UPDATE participacoes SET estado='aceita' WHERE mesa=? AND usuario=? AND estado='proposta' AND codigo=?")
      .run(this.room,user,code).changes) return 'Confirmação inválida. Confira /mesa convite.'
    return 'Acordo aceito. Use /mesa entrar com seu personagem ou /mesa recusar para cancelar.'
  }
  cancel(p:Plan) {
    if(p.estado==='ativa') {
      this.db.prepare("UPDATE participacoes SET estado='cancelada' WHERE mesa=? AND usuario=?").run(this.room,p.usuario)
      this.db.prepare("UPDATE participantes_discord SET estado='removido' WHERE mesa=? AND usuario=?").run(this.room,p.usuario)
    } else if(p.estado==='proposta'||p.estado==='aceita') {
      this.db.prepare('DELETE FROM participacoes WHERE mesa=? AND usuario=?').run(this.room,p.usuario)
      this.db.prepare("DELETE FROM participantes_discord WHERE mesa=? AND usuario=? AND estado='convite'").run(this.room,p.usuario)
    }
  }
  activate(user:string) {
    this.db.prepare("UPDATE participacoes SET estado='ativa' WHERE mesa=? AND usuario=? AND estado='aceita'").run(this.room,user)
  }
  // Só a passagem efetiva de cena dispara o acordo. Encerrar manualmente cancela a participação.
  settle(game:Lighthouse,campaign:number,abort=false) {
    const due=this.db.prepare(`SELECT p.*,m.ficha FROM participacoes p JOIN participantes_discord m USING(mesa,usuario)
      JOIN mesas_discord d ON p.mesa=d.id JOIN farol f ON f.campanha=d.campanha
      WHERE p.mesa=? AND d.campanha=? AND p.estado IN ('ativa','proposta','aceita')
        AND (? OR p.saida<=f.etapa) ORDER BY m.ficha`)
      .all(this.room,campaign,Number(abort)) as (Plan & {ficha:number})[]
    if(!due.length) return ''
    const state=game.state(campaign)
    const lines:string[]=[]
    for(const p of due) {
      if(abort||p.estado!=='ativa') {
        this.cancel(p)
        if(p.estado==='ativa') game.setActive(campaign,p.ficha,false)
        continue
      }
      const hero=state.active.find(h=>h.id===p.ficha)!
      const fate=avoided(p,hero.id,state)?null:p.destino
      const fatal=fate==='heroica'||fate==='tragica'
      const seen=fate==='heroica'||fate==='traicao'||fate==='vilao'
      const line=hero.nome+' '+(fate?endings[fate][2]:'sobrevive à travessia e parte com a próxima maré.')+
        (seen?' Lia, vigia do porto, presencia a cena.':'')
      const event=game.game.record({campanha:campaign,sessao:state.sessao,ator:hero.id,chave:'legado-'+hero.id,
        acesso:'mesa',texto:line,mudanca:fatal?{vida:0}:undefined,
        cena:{lugar:scenes[p.saida-1].title,data:'Noite da maré',descricao:line}})
      if(fatal) this.db.prepare('UPDATE pessoas SET falecimento=(SELECT ano FROM campanhas WHERE id=?) WHERE campanha=? AND ficha=?')
        .run(campaign,campaign,hero.id)
      if(fate==='retorno') this.db.prepare('INSERT INTO pendencias(campanha,sessao,texto) VALUES (?,?,?)')
        .run(campaign,state.sessao,'Na próxima temporada, retomar a promessa de '+hero.nome+'.')
      const memories=new Memories(this.db,campaign)
      const npc=fate==='npc'?memories.create(hero.nome):null
      // Uma única testemunha identificada. Outros NPCs só saberão pelo sistema de relatos.
      let witness:number|null=null
      if(seen) {
        const known=this.db.prepare('SELECT testemunha FROM participacoes WHERE mesa=? AND testemunha IS NOT NULL LIMIT 1')
          .get(this.room)
        witness=known?Number(known.testemunha):memories.create('Lia, vigia do porto')
        memories.observe(witness,event.ordem,{assunto:fate==='heroica'?'resgate':'ameaça',alvo:'autor',
          confianca:100,pista:'Lia reconheceu o rosto à luz do farol.',sentimento:fate==='heroica'?'gratidão':'rancor'})
      }
      this.db.prepare('UPDATE equipe SET ativo=0 WHERE campanha=? AND ficha=?').run(campaign,hero.id)
      this.db.prepare("UPDATE participantes_discord SET estado='removido' WHERE mesa=? AND usuario=?").run(this.room,p.usuario)
      this.db.prepare("UPDATE participacoes SET estado='concluida',evento=?,npc=?,testemunha=? WHERE mesa=? AND usuario=?")
        .run(event.ordem,npc,witness,this.room,p.usuario)
      lines.push(line)
    }
    return lines.length?'\n'+lines.join('\n'):''
  }
}
