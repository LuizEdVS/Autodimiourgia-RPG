import { randomInt, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { Campaigns } from './campaigns.ts'
import { atomic } from './schema.ts'

export const skills=['investigar','agir','convencer'] as const
export type Skill=typeof skills[number]
export const scenes=[
  {
    title:'O cais sem sombra',
    intro:'Cada vez que a luz do farol pisca, um barco desaparece. A barqueira Iara segura um remo partido. “Meu filho está no último barco. O sino tocou debaixo da água.” Como vocês chegam à torre?',
    options:['Ler as marcas de maré','Lançar uma corda até a escada','Pedir a Iara a rota pelo canal'],
    wins:['As marcas revelam degraus sob a espuma.','A corda se prende à torre e abre uma travessia.','Iara desenha a passagem segura no sal do cais.'],
    losses:['Uma onda apaga as marcas.','A corda arrebenta contra os recifes.','Iara tenta falar, mas o sino abafa a resposta.']
  },
  {
    title:'O vigia de sal',
    intro:'Na escada, um vigia de sal arrasta uma âncora. “Ninguém sobe enquanto a chama estiver acesa.” Duas correntes sustentam a armadura. Como vocês passam?',
    options:['Achar o elo fraco','Aparar a âncora e cortar uma corrente','Convencer o vigia a baixar a guarda'],
    wins:['Um toque no fecho certo desfaz uma corrente.','A lâmina rompe um elo e a âncora oscila.','O vigia hesita e solta uma corrente.'],
    losses:['A ferrugem escondia um segundo fecho.','A âncora atravessa a defesa.','O vigia cerra os punhos e avança.']
  },
  {
    title:'A lente afogada',
    intro:'Dentro da lente, barcos minúsculos batem contra o vidro. O menino de Iara encosta a mão no cristal. “Apontem a luz para o mar!” O que vocês fazem?',
    options:['Decifrar os símbolos da lente','Girar a manivela emperrada','Guiar os barcos com a voz'],
    wins:['Um símbolo se acende na direção do porto.','A lente gira para a enseada.','Uma fila de velas segue o som da voz.'],
    losses:['Um símbolo falso projeta a luz contra a parede.','A manivela escapa das mãos.','O vento engole o chamado.']
  }
]
export type Check={
  campanha:number, ficha:number, turno:number, pedido:string, acao:string, pericia:Skill,
  bonus:number, dificuldade:number, dado:number|null, efeito:string|null, narracao:string|null
}
type Run={campanha:number,sessao:number,turno:number,pausa:number,teto:number,chamadas:number}
type Hero={id:number,nome:string,vida:number} & Record<Skill,number>
export function success(row:Check) {
  return row.dado!==null && row.dado+row.bonus>=row.dificuldade
}
export function receipt(row:Check) {
  if(row.dado===null) throw Error('Teste pendente.')
  return row.pericia+' · d20 '+row.dado+' + '+row.bonus+' = '+(row.dado+row.bonus)+
    ' · dificuldade '+row.dificuldade+' · '+(success(row)?'sucesso':'falha')
}

function outcome(test:Check,history:Check[]) {
  const scene=scenes[Math.floor(test.turno/2)]
  const won=success(test)
  let effect=(won?scene.wins:scene.losses)[skills.indexOf(test.pericia)]
  // Se ambos fizerem a mesma manobra, mostrar o que o segundo acrescentou.
  const previous=history.at(-1)
  if(test.turno%2 && previous?.pericia===test.pericia && success(previous)) {
    const followUp=[
      ['O caminho é confirmado. Iara amarra o barco no último degrau.','Uma onda quase derruba a dupla, mas o caminho já está aberto.'],
      ['O último elo cede e a âncora cai no chão.','O vigia protege o último elo com o corpo.'],
      ['Uma segunda faixa de luz abre caminho para os barcos.','A luz vacila, mas o primeiro feixe continua firme.']
    ]
    effect=followUp[Math.floor(test.turno/2)][won?0:1]
  }
  const wins=history.filter(success).length+Number(won)
  if(test.turno===1) effect+=wins?' A dupla chega a tempo de surpreender o vigia.':' A maré os empurra até a torre. O vigia já os espera.'
  if(test.turno===2 || test.turno===3) {
    const chains=2-history.slice(2).filter(success).length-Number(won)
    effect+=(won?'':' O contra-ataque custa 1 de vida.')+' Correntes restantes — '+chains+'.'
    if(test.turno===3) effect+=chains?' A dupla escapa pela escotilha, perseguida pelo vigia.':' Livre da armadura, o vigia entrega a chave da lente.'
  }
  if(test.turno===5) {
    const rescued=history.slice(4).some(success)||won
    effect+=!rescued?' A luz se apaga. Iara guarda a lente, onde ainda ecoam as vozes dos barcos.':
      wins>=4?' Todos os barcos voltam. Iara abraça o filho e o sino finalmente se cala.':
      ' O barco do menino alcança o cais. As outras velas continuam presas no vidro.'
  }
  return effect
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
  create(first:string,second:string,limit=0) {
    const names=[first.trim(),second.trim()]
    if(names.some(n=>!n || n.length>32 || /[\p{Cc}\p{Cf}]/u.test(n)) || names[0].toLowerCase()===names[1].toLowerCase())
      throw Error('Use dois nomes diferentes de até 32 caracteres.')
    if(!Number.isInteger(limit)||limit<0||limit>6) throw Error('Escolha de 0 a 6 chamadas.')
    return atomic(this.db,()=>{
      const id=this.game.create('O Farol das Marés · '+names.join(' e '),'Costa de Vidro','Farol d20','1')
      const session=this.game.scene(id).sessao
      this.db.prepare('INSERT INTO farol(campanha,sessao,teto) VALUES (?,?,?)').run(id,session,limit)
      names.forEach((name,i)=>{
        const hero=this.game.character(id,this.game.player(name),name,3)
        this.db.prepare('INSERT INTO equipe VALUES (?,?,?,?,?,?)').run(id,hero,i,...(i?[1,3,2]:[3,1,2]))
      })
      this.db.prepare('UPDATE cenas SET lugar=?,descricao=? WHERE campanha=?').run(scenes[0].title,scenes[0].intro,id)
      return id
    })
  }
  state(id:number) {
    const run=this.db.prepare('SELECT * FROM farol WHERE campanha=?').get(id) as Run|undefined
    if(!run) throw Error('Aventura inexistente.')
    const heroes=this.db.prepare(`SELECT f.id,f.nome,f.vida,e.investigar,e.agir,e.convencer FROM equipe e
      JOIN fichas f ON f.id=e.ficha WHERE e.campanha=? ORDER BY iniciativa`).all(id) as Hero[]
    const rows=this.db.prepare('SELECT * FROM testes_farol WHERE campanha=? ORDER BY turno').all(id) as Check[]
    const history=rows.slice(0,run.turno)
    const scene=scenes[Math.floor(run.turno/2)]
    const difficulty=run.turno<2?12:run.turno<4?(history.slice(0,2).some(success)?11:14):
      (history.slice(2,4).every(success)?10:13)
    return {...run,scene,difficulty,heroes,hero:heroes[run.turno%2],pending:rows[run.turno],history}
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
      this.db.prepare(`INSERT INTO testes_farol(pedido,campanha,ficha,turno,acao,pericia,bonus,dificuldade)
        VALUES (?,?,?,?,?,?,?,?)`).run(key,id,actor,s.turno,action,skill,s.hero[skill],s.difficulty)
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
      const damage=(s.turno===2||s.turno===3)&&!success(row)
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
