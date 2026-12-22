import { randomInt, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { Campaigns } from './campaigns.ts'
import { atomic } from './schema.ts'

export const skills=['investigar','agir','convencer'] as const
export type Skill=typeof skills[number]
export const scenes=[
  {
    title:'O cais sem sombra',
    intro:(solo:boolean)=>'Cada vez que a luz do farol pisca, um barco desaparece. A barqueira Iara segura um remo partido. “Meu filho está no último barco. O sino tocou debaixo da água.” '+
      (solo?'Como você chega à torre?':'Como vocês chegam à torre?'),
    options:['Ler as marcas de maré','Lançar uma corda até a escada','Pedir a Iara a rota pelo canal'],
    wins:['As marcas revelam degraus sob a espuma.','A corda se prende à torre e abre uma travessia.','Iara desenha a passagem segura no sal do cais.'],
    losses:['Uma onda apaga as marcas.','A corda arrebenta contra os recifes.','Iara tenta falar, mas o sino abafa a resposta.']
  },
  {
    title:'O vigia de sal',
    intro:(solo:boolean)=>'Na escada, um vigia de sal arrasta uma âncora. “Ninguém sobe enquanto a chama estiver acesa.” Correntes sustentam a armadura. '+
      (solo?'Como você passa?':'Como vocês passam?'),
    options:['Achar o elo fraco','Aparar a âncora e cortar uma corrente','Convencer o vigia a baixar a guarda'],
    wins:['Um toque no fecho certo desfaz uma corrente.','A lâmina rompe um elo e a âncora oscila.','O vigia hesita e solta uma corrente.'],
    losses:['A ferrugem escondia um segundo fecho.','A âncora atravessa a defesa.','O vigia cerra os punhos e avança.']
  },
  {
    title:'A lente afogada',
    intro:(solo:boolean)=>'Dentro da lente, barcos minúsculos batem contra o vidro. O menino de Iara encosta a mão no cristal. '+
      (solo?'“Aponte a luz para o mar!” O que você faz?':'“Apontem a luz para o mar!” O que vocês fazem?'),
    options:['Decifrar os símbolos da lente','Girar a manivela emperrada','Guiar os barcos com a voz'],
    wins:['Um símbolo se acende na direção do porto.','A lente gira para a enseada.','Uma fila de velas segue o som da voz.'],
    losses:['Um símbolo falso projeta a luz contra a parede.','A manivela escapa das mãos.','O vento engole o chamado.']
  }
]
export type Check={
  campanha:number, ficha:number, turno:number,etapa:number, pedido:string, acao:string, pericia:Skill,
  bonus:number, dificuldade:number, dado:number|null, efeito:string|null, narracao:string|null
}
type Run={campanha:number,sessao:number,turno:number,etapa:number,pausa:number,teto:number,chamadas:number}
type Hero={id:number,nome:string,vida:number,ativo:number,xp:number} & Record<Skill,number>
export function success(row:Check) {
  return row.dado!==null && row.dado+row.bonus>=row.dificuldade
}
export function receipt(row:Check) {
  if(row.dado===null) throw Error('Teste pendente.')
  return row.pericia+' · d20 '+row.dado+' + '+row.bonus+' = '+(row.dado+row.bonus)+
    ' · dificuldade '+row.dificuldade+' · '+(success(row)?'sucesso':'falha')
}

function outcome(test:Check,history:Check[]) {
  const scene=scenes[test.etapa]
  const won=success(test)
  const repeat=history.some(r=>r.etapa===test.etapa && r.pericia===test.pericia && success(r))
  const effect=repeat
    ? (won?'A manobra reforça o avanço anterior.':'A tentativa falha, mas o avanço anterior se mantém.')
    : (won?scene.wins:scene.losses)[skills.indexOf(test.pericia)]
  return effect+(test.etapa===1&&!won?' O contra-ataque custa 1 de vida.':'')
}

function conclusion(stage:number,history:Check[],solo:boolean) {
  const attempts=history.filter(r=>r.etapa===stage)
  const won=attempts.some(success)
  if(stage===0) {
    if(won) return (solo?'Você chega':'O grupo chega')+' a tempo de surpreender o vigia.'
    return (solo?'A maré empurra você':'A maré empurra o grupo')+' até a torre. O vigia já está à espera.'
  }
  if(stage===1) return attempts.every(success)?'Livre da armadura, o vigia entrega a chave da lente.':
    (solo?'Você escapa pela escotilha com o vigia no seu encalço.':'O grupo escapa pela escotilha, perseguido pelo vigia.')
  if(!won) return 'A luz se apaga. Iara guarda a lente, onde ainda ecoam as vozes dos barcos.'
  return history.filter(success).length*3>=history.length*2
    ? 'Todos os barcos voltam. Iara abraça o filho e o sino finalmente se cala.'
    : 'O barco do menino alcança o cais. As outras velas continuam presas no vidro.'
}

export class Lighthouse {
  db:DatabaseSync
  game:Campaigns
  #die:()=>number
  constructor(db:DatabaseSync,die=()=>randomInt(1,21)) {
    this.db=db
    this.game=new Campaigns(db)
    this.#die=die
  }
  create(first:string,second?:string,limit=0) {
    const names=[first.trim(),...(second===undefined?[]:[second.trim()])]
    if(names.some(n=>!n || n.length>32 || /[\p{Cc}\p{Cf}]/u.test(n)) || names[0].toLowerCase()===names[1]?.toLowerCase())
      throw Error('Use dois nomes diferentes de até 32 caracteres.')
    if(!Number.isInteger(limit)||limit<0||limit>6) throw Error('Escolha de 0 a 6 chamadas.')
    return atomic(this.db,()=>{
      const id=this.game.create('O Farol das Marés · '+names.join(' e '),'Costa de Vidro','Farol d20','1')
      const session=this.game.scene(id).sessao
      this.db.prepare('INSERT INTO farol(campanha,sessao,teto) VALUES (?,?,?)').run(id,session,limit)
      names.forEach(name=>this.addHero(id,name))
      this.db.prepare('UPDATE cenas SET lugar=?,descricao=? WHERE campanha=?').run(scenes[0].title,scenes[0].intro(names.length===1),id)
      return id
    })
  }
  addHero(id:number,name:string) {
    return atomic(this.db,()=>{
      const s=this.state(id)
      if(!s.scene||!name.trim()||name.length>32||/[\p{Cc}\p{Cf}]/u.test(name)||
        s.heroes.some(h=>h.nome.toLowerCase()===name.trim().toLowerCase())) throw Error('Nome ou aventura inválida.')
      const i=s.heroes.length
      const hero=this.game.character(id,this.game.player(name.trim()),name.trim(),3)
      const bonuses=[[3,1,2],[1,3,2],[2,1,3]][i%3]
      this.db.prepare('INSERT INTO equipe(campanha,ficha,iniciativa,investigar,agir,convencer) VALUES (?,?,?,?,?,?)')
        .run(id,hero,i,...bonuses)
      return hero
    })
  }
  // Um teste já solicitado mantém a vez e a dificuldade, mesmo quando a formação muda.
  setActive(id:number,actor:number,active:boolean) {
    return atomic(this.db,()=>{
      const s=this.state(id)
      if(!s.scene||!s.heroes.some(h=>h.id===actor&&Boolean(h.ativo)!==active)||(!active&&s.active.length===1))
        throw Error('Mudança de grupo inválida.')
      this.db.prepare('UPDATE equipe SET ativo=? WHERE campanha=? AND ficha=?').run(Number(active),id,actor)
      if(active) return ''
      this.db.prepare('DELETE FROM testes_farol WHERE campanha=? AND ficha=? AND dado IS NULL').run(id,actor)
      const after=this.state(id)
      return after.waiting.length?'':this.finish(id,s.etapa,s.history,after.active)
    })
  }
  private finish(id:number,stage:number,history:Check[],active:Hero[]) {
    // Divisão igual, arredondada para baixo. O avanço e o crédito são uma só transação.
    const xp=Math.floor(12/active.length)
    this.db.prepare('UPDATE equipe SET xp=xp+? WHERE campanha=? AND ativo=1').run(xp,id)
    this.db.prepare('UPDATE farol SET etapa=etapa+1 WHERE campanha=?').run(id)
    const solo=active.length===1
    return conclusion(stage,history,solo)+(solo?' Você recebe ':' Cada participante ativo recebe ')+xp+' XP.'
  }
  state(id:number) {
    const run=this.db.prepare('SELECT * FROM farol WHERE campanha=?').get(id) as Run|undefined
    if(!run) throw Error('Aventura inexistente.')
    const heroes=this.db.prepare(`SELECT f.id,f.nome,f.vida,e.ativo,e.xp,e.investigar,e.agir,e.convencer FROM equipe e
      JOIN fichas f ON f.id=e.ficha WHERE e.campanha=? ORDER BY iniciativa`).all(id) as Hero[]
    const rows=this.db.prepare('SELECT * FROM testes_farol WHERE campanha=? ORDER BY turno').all(id) as Check[]
    const history=rows.slice(0,run.turno)
    const active=heroes.filter(h=>h.ativo)
    const current=scenes[run.etapa]
    const scene=current && {...current,intro:current.intro(active.length===1)}
    const previous=history.filter(r=>r.etapa===run.etapa-1)
    const played=new Set(history.filter(r=>r.etapa===run.etapa).map(r=>r.ficha))
    const waiting=active.filter(h=>!played.has(h.id))
    const pending=rows[run.turno]
    const hero=waiting.find(h=>h.id===pending?.ficha)??waiting[0]??active[0]
    const base=run.etapa===0?12:run.etapa===1?(previous.some(success)?11:14):(previous.every(success)?10:13)
    const difficulty=pending?.dificuldade??(base+(active.length===1?-1:Math.floor(active.length/3)))
    return {...run,scene,difficulty,heroes,active,waiting,hero,pending,history}
  }
  pause(id:number,value:boolean) {
    this.db.prepare('UPDATE farol SET pausa=? WHERE campanha=?').run(Number(value),id)
  }
  request(id:number,actor:number,skill:Skill,description='') {
    return atomic(this.db,()=>{
      const s=this.state(id)
      if(s.pausa || !s.scene || s.hero.id!==actor || !skills.includes(skill) || s.hero.vida<1)
        throw Error('Ação indisponível neste turno.')
      const action=description.trim()||s.scene.options[skills.indexOf(skill)]
      if(action.length>240 || /[\p{Cc}\p{Cf}]/u.test(action)) throw Error('Use até 240 caracteres em uma linha.')
      if(s.pending) {
        if(s.pending.acao!==action||s.pending.pericia!==skill) throw Error('Já existe um teste pendente.')
        return s.pending.pedido
      }
      const key=randomUUID()
      this.db.prepare(`INSERT INTO testes_farol(pedido,campanha,ficha,turno,acao,pericia,bonus,dificuldade,etapa)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(key,id,actor,s.turno,action,skill,s.hero[skill],s.difficulty,s.etapa)
      return key
    })
  }
  cancel(id:number,actor:number,key:string) {
    return atomic(this.db,()=>{
      const s=this.state(id)
      if(s.pausa||s.hero.id!==actor||s.pending?.pedido!==key) throw Error('Pedido indisponível.')
      this.db.prepare('DELETE FROM testes_farol WHERE campanha=? AND pedido=? AND dado IS NULL').run(id,key)
    })
  }
  roll(id:number,actor:number,key:string) {
    return atomic(this.db,()=>{
      const s=this.state(id)
      if(s.pausa) throw Error('Mesa pausada.')
      const prior=s.history.find(r=>r.pedido===key && r.ficha===actor)
      if(prior) return {check:prior,repeated:true}
      if(!s.pending || s.pending.pedido!==key || actor!==s.hero.id || s.hero.vida<1)
        throw Error('Pedido inválido para esta ficha.')
      const die=this.#die()
      if(!Number.isInteger(die)||die<1||die>20) throw Error('Dado inválido.')
      const row={...s.pending,dado:die}
      row.efeito=outcome(row,s.history)
      if(s.waiting.length===1) row.efeito+=' '+this.finish(id,s.etapa,[...s.history,row],s.active)
      const damage=s.etapa===1&&!success(row)
      this.game.record({campanha:id,sessao:s.sessao,ator:actor,chave:'farol-'+key,acesso:'mesa',
        texto:row.acao+' · '+receipt(row)+' · '+row.efeito,
        mudanca:damage?{vida:s.hero.vida-1}:undefined,
        cena:{lugar:s.scene.title,data:'Noite da maré',descricao:row.efeito}})
      this.db.prepare('UPDATE testes_farol SET dado=?,efeito=? WHERE pedido=?').run(die,row.efeito,key)
      this.db.prepare('UPDATE farol SET turno=turno+1 WHERE campanha=?').run(id)
      return {check:row,repeated:false}
    })
  }
}
