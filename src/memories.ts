import { DatabaseSync } from 'node:sqlite'
import { atomic } from './schema.ts'

export const subjects=['resgate','furto','desaparecimento','ameaça','ajuda','reparação'] as const
export const feelings=['neutro','gratidão','rancor','medo','confiança'] as const
type Feeling=typeof feelings[number]
type Subject=typeof subjects[number]
type Identity='ignorada'|'suspeita'|'reconhecida'
type Evidence={assunto:Subject,pista?:string,confianca:number,sentimento?:Feeling}
type Witness=Evidence & {alvo:'ninguém'|'autor'|'grupo',grupo?:string}
type Delivery={identidade:boolean,pista:boolean,confianca:number,sentimento?:Feeling}
type RecordData=Evidence & {
  origem:'viu'|'descobriu'|'ouviu'|'deduziu',evento:number,anterior?:number,
  certeza:Identity,pessoa?:number|null,grupo?:string|null
}

function label(value:string) {
  if(typeof value!=='string'||!value.trim()||value.length>120||/[\x00-\x1f\x7f]/.test(value))
    throw Error('Use um rótulo de 1 a 120 caracteres.')
  return value.trim()
}
function score(value:number) {
  if(!Number.isInteger(value)||value<0||value>100) throw Error('Confiança deve ser inteira, de 0 a 100.')
  return value
}

// Um operador local determina o que foi perceptível. O intérprete só recebe perspective().
export class Memories {
  #db:DatabaseSync
  #campaign:number

  constructor(db:DatabaseSync,campaign:number) {
    this.#campaign=campaign
    this.#db=db
    if(!db.isTransaction) db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
  }

  create(name:string) {
    return Number(this.#db.prepare('INSERT INTO npcs(campanha,nome) VALUES (?,?)')
      .run(this.#campaign,label(name)).lastInsertRowid)
  }

  list() {
    return this.#db.prepare('SELECT id,nome FROM npcs WHERE campanha=? ORDER BY id').all(this.#campaign)
  }

  alive(npc:number) {
    this.#npc(npc)
    return !!this.#db.prepare('SELECT 1 FROM pessoas WHERE campanha=? AND npc=? AND falecimento IS NULL')
      .get(this.#campaign,npc)
  }

  // Seleção reservada à administração. Anotações individuais não são fontes de percepção.
  eventsForAdmin() {
    return this.#db.prepare(`SELECT ordem AS id,ano,data_jogo,lugar,texto FROM eventos
      WHERE campanha=? AND acesso<>'individual' ORDER BY ordem DESC`).all(this.#campaign)
  }

  #npc(id:number) {
    if (!this.#db.prepare('SELECT 1 FROM npcs WHERE campanha=? AND id=?').get(this.#campaign,id))
      throw Error('NPC fora desta campanha.')
  }

  #known(npc:number,id:number) {
    const row=this.#db.prepare('SELECT * FROM lembrancas WHERE campanha=? AND npc=? AND id=?')
      .get(this.#campaign,npc,id)
    if (!row) throw Error('Este NPC não possui essa lembrança.')
    return row
  }

  #save(npc:number,data:RecordData) {
    if(!this.alive(npc)) throw Error('Um NPC falecido não pode adquirir lembranças.')
    const feeling=data.sentimento??'neutro'
    if(!subjects.includes(data.assunto)||!feelings.includes(feeling)) throw Error('Assunto ou sentimento inválido.')
    if(data.certeza!=='reconhecida' && feeling!=='neutro') throw Error('Sem reconhecimento, não há reação dirigida.')
    if(data.pista && data.certeza==='ignorada') {
      // Não consultar o autor real. A mesma regra vale para todos os nomes conhecidos na mesa.
      const tokens=(s:string)=>' '+s.normalize('NFD').replace(/\p{M}/gu,'')
        .toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '
      const clue=tokens(data.pista)
      const names=this.#db.prepare(`SELECT nome FROM fichas WHERE campanha=?
        UNION SELECT grupo AS nome FROM lembrancas WHERE campanha=? AND grupo IS NOT NULL`)
        .all(this.#campaign,this.#campaign)
      if(names.some(row=>clue.includes(tokens(String(row.nome)))))
        throw Error('A pista contém um nome. Omita o detalhe para preservar a identidade.')
    }
    const result=this.#db.prepare(`INSERT INTO lembrancas
      (campanha,npc,evento,sessao,data_jogo,local_aprendizado,origem,anterior,assunto,
       pista,pessoa,grupo,certeza,confianca,sentimento)
      SELECT campanha,?,?,sessao,data_jogo,lugar,?,?,?,?,?,?,?,?,? FROM cenas WHERE campanha=?`)
      .run(npc,data.evento,data.origem,data.anterior??null,data.assunto,
        data.pista?label(data.pista):'',data.pessoa??null,data.grupo??null,
        data.certeza,score(data.confianca),feeling,this.#campaign)
    if (!result.changes) throw Error('Campanha sem cena ativa.')
    return Number(result.lastInsertRowid)
  }

  observe(npc:number,event:number,input:Witness) {
    return atomic(this.#db,()=>{
      if(!['ninguém','autor','grupo'].includes(input.alvo)) throw Error('Alvo inválido.')
      if(input.assunto==='desaparecimento' && input.alvo!=='ninguém')
        throw Error('Descobrir a falta não identifica quem levou o objeto.')
      const identified=input.alvo!=='ninguém'
      if(identified && (!input.pista?.trim()||input.confianca<70))
        throw Error('O reconhecimento exige evidência explícita e confiança de pelo menos 70.')
      // O ramo sem reconhecimento nunca carrega o ator, nem mesmo para construir a frase.
      const column=input.alvo==='autor'?'ator':'NULL'
      const fact=this.#db.prepare('SELECT ano,'+column+' AS pessoa FROM eventos WHERE campanha=? AND ordem=? AND acesso<>\'individual\'')
        .get(this.#campaign,event)
      if(!fact) throw Error('Acontecimento indisponível nesta campanha.')
      const born=this.#db.prepare('SELECT nascimento FROM pessoas WHERE campanha=? AND npc=?').get(this.#campaign,npc)
      if(input.assunto!=='desaparecimento' && born?.nascimento!=null && Number(born.nascimento)>Number(fact.ano))
        throw Error('O NPC ainda não tinha nascido no ano do evento. Use um relato.')
      const exists=this.#db.prepare(`SELECT 1 FROM lembrancas WHERE campanha=? AND npc=? AND evento=?
        AND origem IN ('viu','descobriu')`).get(this.#campaign,npc,event)
      if(exists) throw Error('Percepção já registrada para este acontecimento.')
      return this.#save(npc,{
        evento:event,origem:input.assunto==='desaparecimento'?'descobriu':'viu',
        assunto:input.assunto,certeza:identified?'reconhecida':'ignorada',
        pessoa:fact.pessoa===null?null:Number(fact.pessoa),grupo:input.alvo==='grupo'?label(input.grupo??''):null,
        pista:input.pista,confianca:input.confianca,sentimento:input.sentimento
      })
    })
  }

  deduce(npc:number,memory:number,suspect:number,confidence:number) {
    return atomic(this.#db,()=>{
      const source=this.#known(npc,memory)
      if(!source.pista || source.certeza!=='ignorada') throw Error('A hipótese precisa de uma pista sem identificação.')
      if(this.#db.prepare("SELECT 1 FROM lembrancas WHERE origem='deduziu' AND anterior=? AND pessoa=?").get(memory,suspect))
        throw Error('Hipótese já registrada para essa pista.')
      if(!this.#db.prepare('SELECT 1 FROM fichas WHERE campanha=? AND id=?').get(this.#campaign,suspect))
        throw Error('Personagem fora desta campanha.')
      return this.#save(npc,{
        evento:Number(source.evento),anterior:memory,origem:'deduziu',assunto:source.assunto as Subject,
        pessoa:suspect,certeza:'suspeita',pista:String(source.pista),
        confianca:Math.min(score(confidence),Number(source.confianca),69)
      })
    })
  }

  tell(from:number,memory:number,to:number,options:Delivery) {
    return atomic(this.#db,()=>{
      if(from===to) throw Error('Escolha outro ouvinte.')
      if(!this.alive(from)) throw Error('Um NPC falecido não pode contar uma história.')
      if(typeof options.identidade!=='boolean'||typeof options.pista!=='boolean') throw Error('Defina o que transmitir.')
      const src=this.#known(from,memory)
      const loop=this.#db.prepare(`WITH RECURSIVE cadeia(id,npc,anterior) AS (
        SELECT id,npc,anterior FROM lembrancas WHERE campanha=? AND id=?
        UNION SELECT l.id,l.npc,l.anterior FROM lembrancas l JOIN cadeia c ON l.id=c.anterior
      ) SELECT 1 FROM cadeia WHERE npc=?`).get(this.#campaign,memory,to)
      if(loop) throw Error('Esse relato já passou pelo ouvinte.')
      const known=this.#db.prepare('SELECT 1 FROM lembrancas WHERE campanha=? AND npc=? AND anterior=? AND origem=\'ouviu\'')
        .get(this.#campaign,to,memory)
      if(known) throw Error('Relato já entregue.')
      const confidence=Math.min(score(options.confianca),Number(src.confianca))
      let certainty:Identity=options.identidade?src.certeza as Identity:'ignorada'
      if(certainty==='reconhecida' && confidence<70) certainty='suspeita'
      return this.#save(to,{
        evento:Number(src.evento),anterior:memory,origem:'ouviu',assunto:src.assunto as Subject,
        pista:options.pista?String(src.pista):'',certeza:certainty,confianca:confidence,
        pessoa:options.identidade&&src.pessoa!==null?Number(src.pessoa):null,
        grupo:options.identidade&&src.grupo!==null?String(src.grupo):null,
        sentimento:options.sentimento
      })
    })
  }

  // A projeção não inclui o conteúdo original, o identificador do evento nem os dados de outros NPCs.
  perspective(npc:number) {
    this.#npc(npc)
    return this.#db.prepare(`SELECT l.assunto,l.origem,l.ano,l.data_jogo AS data,l.local_aprendizado AS local,
      CASE WHEN l.origem='ouviu' THEN fonte.nome END AS narrador,
      l.pista,l.certeza,l.confianca,f.nome AS pessoa,l.grupo,l.sentimento
      FROM lembrancas l LEFT JOIN lembrancas base ON base.id=l.anterior
      LEFT JOIN npcs fonte ON fonte.id=base.npc
      LEFT JOIN fichas f ON f.id=l.pessoa
      WHERE l.campanha=? AND l.npc=? ORDER BY l.id`).all(this.#campaign,npc)
  }

  indexForAdmin(npc:number) {
    this.#npc(npc)
    return this.#db.prepare(`SELECT id,assunto,origem,ano,data_jogo,pista,certeza FROM lembrancas
      WHERE campanha=? AND npc=? ORDER BY id`).all(this.#campaign,npc)
  }

  // A identidade da visita deve ser confirmada antes de usar este método.
  // Um grupo só é reconhecido por seu próprio sinal, nunca por associação automática.
  attitude(npc:number,target:{pessoa:number}|{grupo:string}) {
    this.#npc(npc)
    const column='pessoa' in target?'pessoa':'grupo'
    const value='pessoa' in target?target.pessoa:label(target.grupo)
    const rows=this.#db.prepare(`SELECT DISTINCT sentimento FROM lembrancas
      WHERE campanha=? AND npc=? AND certeza='reconhecida' AND sentimento<>'neutro' AND ${column}=?
      ORDER BY sentimento`).all(this.#campaign,npc,value)
    return rows.map(row=>String(row.sentimento))
  }
}

export function speak(knowledge:ReturnType<Memories['perspective']>[number]) {
  const k=knowledge
  const subject=k.origem==='ouviu' ? String(k.narrador)+' me contou sobre ' : 'Lembro de '
  const topic:Record<Subject,string>={
    resgate:'um resgate',furto:'um furto',ameaça:'uma ameaça',ajuda:'uma ajuda',
    reparação:'uma reparação',desaparecimento:'um objeto que sumiu'
  }
  const start=subject+topic[k.assunto as Subject]+'. '
  const name=String(k.pessoa??k.grupo)
  if(k.certeza==='suspeita') return start+'Desconfio de '+name+', mas posso estar enganado.'
  if(k.certeza==='ignorada') return start+(k.pista?'Minha única pista é “'+k.pista+'”. Você sabe algo sobre isso?':'Não sei quem foi.')
  const response:Record<Feeling,string>={
    'gratidão':'Quero agradecer.',medo:'Prefiro manter distância.',rancor:'Quero uma explicação.',
    confiança:'Eu confio nessa pessoa.',neutro:''
  }
  return (start+'Foi '+name+'. '+response[k.sentimento as Feeling]).trim()
}
