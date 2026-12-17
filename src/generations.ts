import { DatabaseSync } from 'node:sqlite'
import { atomic } from './schema.ts'

export const relations=['filiação','adoção','casamento','convivência','contato'] as const
type Relation=typeof relations[number]
type Person={id:number,nome:string,npc:number|null,ficha:number|null,nascimento:number|null,
  falecimento:number|null,idade:number|null,limite:number|null}

function validYear(n:number) {
  if(!Number.isSafeInteger(n)||n<0||n>1_000_000) throw Error('Use um inteiro de 0 a 1.000.000.')
  return n
}

function label(value:string) {
  if(!value.trim()||value.length>120||/[\x00-\x1f\x7f]/.test(value)) throw Error('Texto inválido.')
  return value.trim()
}

const peopleQuery=`SELECT p.id,coalesce(n.nome,f.nome) AS nome,p.npc,p.ficha,p.nascimento,
  coalesce(p.falecimento,c.ano)-p.nascimento AS idade,p.limite,p.falecimento
  FROM pessoas p JOIN campanhas c ON c.id=p.campanha
  LEFT JOIN npcs n ON n.id=p.npc LEFT JOIN fichas f ON f.id=p.ficha WHERE p.campanha=?`

export class Generations {
  #db:DatabaseSync
  #id:number
  constructor(db:DatabaseSync,campaign:number) {
    this.#db=db
    this.#id=campaign
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
    this.clock()
  }

  clock() {
    const row=this.#db.prepare('SELECT ano,mortalidade FROM campanhas WHERE id=?').get(this.#id)
    if(!row) throw Error('Campanha inexistente.')
    return {year:Number(row.ano),mortality:row.mortalidade===1}
  }

  mortality(enabled:boolean) {
    if(typeof enabled!=='boolean') throw Error('Opção inválida.')
    this.#db.prepare('UPDATE campanhas SET mortalidade=? WHERE id=?').run(Number(enabled),this.#id)
  }

  people() {
    return this.#db.prepare(peopleQuery+' ORDER BY p.id').all(this.#id) as Person[]
  }

  person(id:number) {
    const row=this.#db.prepare(peopleQuery+' AND p.id=?').get(this.#id,id)
    if(!row) throw Error('Pessoa fora da campanha.')
    return row as Person
  }

  #living(id:number) {
    const person=this.person(id)
    if(person.falecimento!==null) throw Error('Pessoa já falecida.')
    return person
  }

  // A idade é medida no ano corrente. Registrar um limite nunca mata alguém retroativamente.
  configure(id:number,age:number,limit:number|null=null) {
    atomic(this.#db,()=>{
      const p=this.#living(id)
      const birth=this.clock().year-validYear(age)
      if(limit!==null && (p.ficha!==null || validYear(limit)<=age))
        throw Error('Somente NPCs podem ter um limite acima da idade atual.')
      if(p.nascimento!==null && p.nascimento!==birth) throw Error('Ano de nascimento já definido.')
      const conflict=this.#db.prepare(`SELECT 1 FROM vinculos v
        JOIN pessoas other ON other.id=CASE WHEN v.origem=? THEN v.destino ELSE v.origem END
        WHERE v.campanha=? AND v.tipo IN ('filiação','adoção') AND
        ((v.origem=? AND other.nascimento<=?) OR (v.destino=? AND other.nascimento>=?))`)
        .get(id,this.#id,id,birth,id,birth)
      if(conflict) throw Error('Idade incompatível com a árvore familiar.')
      if(p.npc!==null && this.#db.prepare('SELECT 1 FROM lembrancas WHERE npc=? AND ano<?').get(p.npc,birth))
        throw Error('A pessoa já tinha uma lembrança anterior a essa data.')
      if(p.ficha!==null && this.#db.prepare('SELECT 1 FROM eventos WHERE ator=? AND ano<?').get(p.ficha,birth))
        throw Error('A ficha já tinha uma ação anterior a essa data.')
      this.#db.prepare('UPDATE pessoas SET nascimento=?,limite=? WHERE campanha=? AND id=?').run(birth,limit,this.#id,id)
    })
  }

  #descendant(parent:number,child:number) {
    return !!this.#db.prepare(`WITH RECURSIVE linha(id) AS (
      SELECT destino FROM vinculos WHERE campanha=? AND origem=? AND tipo IN ('filiação','adoção')
      UNION SELECT v.destino FROM vinculos v JOIN linha l ON v.origem=l.id
        WHERE v.campanha=? AND v.tipo IN ('filiação','adoção')
    ) SELECT 1 FROM linha WHERE id=?`).get(this.#id,parent,this.#id,child)
  }

  link(a:number,b:number,kind:Relation) {
    return atomic(this.#db,()=>{
      if(a===b||!relations.includes(kind)) throw Error('Vínculo inválido.')
      const first=this.#living(a),second=this.#living(b)
      const family=kind==='adoção'||kind==='filiação'
      if(family || kind==='casamento') {
        const reverse=this.#descendant(b,a)
        if(reverse || (!family && this.#descendant(a,b))) throw Error('Relação incompatível com a linhagem.')
      }
      if(family) {
        if(first.nascimento!==null && second.nascimento!==null && first.nascimento>=second.nascimento)
          throw Error('Idade incompatível com a árvore familiar.')
        if(this.#db.prepare(`SELECT 1 FROM vinculos WHERE campanha=? AND tipo IN ('filiação','adoção')
            AND origem=? AND destino=?`).get(this.#id,a,b)) throw Error('Filiação já registrada.')
        if(this.#db.prepare(`SELECT 1 FROM vinculos WHERE campanha=? AND tipo='casamento'
            AND origem=? AND destino=?`).get(this.#id,Math.min(a,b),Math.max(a,b))) throw Error('Vínculo incompatível.')
      } else if (b<a) [a,b]=[b,a]
      const result=this.#db.prepare('INSERT OR IGNORE INTO vinculos VALUES (?,?,?,?,?)')
        .run(this.#id,a,b,kind,this.clock().year)
      if(!result.changes) throw Error('Vínculo já registrado.')
    })
  }

  links() {
    const names=new Map(this.people().map(p=>[p.id,p.nome]))
    return this.#db.prepare('SELECT ano,origem,tipo,destino FROM vinculos WHERE campanha=? ORDER BY ano,rowid')
      .all(this.#id).map(r=>({
        ano:Number(r.ano),origem:Number(r.origem),tipo:String(r.tipo),destino:Number(r.destino),
        de:names.get(Number(r.origem)),para:names.get(Number(r.destino))
      }))
  }

  descendants(id:number) {
    this.person(id)
    return this.#db.prepare(`WITH RECURSIVE arvore(id,geracao) AS (
      SELECT ?,0 UNION SELECT v.destino,a.geracao+1 FROM vinculos v JOIN arvore a ON a.id=v.origem
        WHERE v.campanha=? AND v.tipo IN ('filiação','adoção')
    ) SELECT a.id,coalesce(n.nome,f.nome) AS nome,min(geracao) AS geracao FROM arvore a
      JOIN pessoas p ON p.id=a.id LEFT JOIN npcs n ON n.id=p.npc LEFT JOIN fichas f ON f.id=p.ficha
      WHERE geracao>0 GROUP BY a.id ORDER BY geracao,a.id`).all(id,this.#id)
  }

  planBirth(parent:number,name:string,year:number) {
    return atomic(this.#db,()=>{
      this.#living(parent)
      if(validYear(year)<=this.clock().year) throw Error('Selecione um ano futuro.')
      const result=this.#db.prepare('INSERT OR IGNORE INTO nascimentos(campanha,ano,nome,responsavel) VALUES(?,?,?,?)')
        .run(this.#id,year,label(name),parent)
      if(!result.changes) throw Error('Nascimento já registrado.')
      return Number(result.lastInsertRowid)
    })
  }

  births() {
    return this.#db.prepare('SELECT ano,nome,responsavel,estado,filho FROM nascimentos WHERE campanha=? ORDER BY ano,id')
      .all(this.#id)
  }

  // Destino absoluto. Só os anos com eventos são processados, inclusive em saltos longos.
  advanceTo(year:number) {
    return atomic(this.#db,()=>{
      const db=this.#db
      const start=this.clock()
      if(validYear(year)<start.year) throw Error('O calendário não pode retroceder.')
      if(year===start.year) return []
      const log:string[]=[]
      const due=db.prepare(`SELECT id,ano,nome,responsavel FROM nascimentos
        WHERE campanha=? AND estado='previsto' AND ano<=? ORDER BY ano,id`).all(this.#id,year)
      const deaths=start.mortality?db.prepare(`SELECT p.id,n.nome,max(?,p.nascimento+p.limite) AS ano
        FROM pessoas p JOIN npcs n ON n.id=p.npc WHERE p.campanha=? AND p.falecimento IS NULL
        AND p.nascimento+p.limite<=? ORDER BY ano,p.id`).all(start.year+1,this.#id,year):[]
      // No mesmo ano, o falecimento tem precedência sobre o nascimento planejado.
      for(const row of [...deaths,...due].sort((x,y)=>Number(x.ano)-Number(y.ano))) {
        if(row.responsavel===undefined) {
          db.prepare('UPDATE pessoas SET falecimento=? WHERE id=? AND campanha=?').run(row.ano,row.id,this.#id)
          log.push('Ano '+row.ano+' · faleceu '+row.nome)
          continue
        }
        const parent=this.person(Number(row.responsavel))
        if(parent.falecimento!==null) {
          db.prepare("UPDATE nascimentos SET estado='cancelado' WHERE id=?").run(row.id)
          log.push('Ano '+row.ano+' · nascimento cancelado por falecimento do responsável')
          continue
        }
        const npc=db.prepare('INSERT INTO npcs(campanha,nome) VALUES (?,?)').run(this.#id,row.nome).lastInsertRowid
        const child=db.prepare('UPDATE pessoas SET nascimento=? WHERE npc=? RETURNING id').get(row.ano,npc)!
        db.prepare("INSERT INTO vinculos VALUES (?,?,?,'filiação',?)").run(this.#id,parent.id,child.id,row.ano)
        db.prepare("UPDATE nascimentos SET estado='realizado',filho=? WHERE id=?").run(child.id,row.id)
        log.push('Ano '+row.ano+' · nasceu '+row.nome)
      }
      db.prepare('UPDATE campanhas SET ano=? WHERE id=?').run(year,this.#id)
      return log
    })
  }

  // Uma pista em comum só suscita uma pergunta. A carta é uma comprovação validada pelo operador.
  encounter(host:number,visitor:number,signal:string,letter=false) {
    return atomic(this.#db,()=>{
      const npc=this.#living(host)
      this.#living(visitor)
      if(!npc.npc||host===visitor||typeof letter!=='boolean') throw Error('Encontro inválido.')
      const sign=label(signal)
      const normalize=(s:string)=>s.normalize('NFC').toLocaleLowerCase('pt-BR')
      const known=this.#db.prepare(`SELECT l.id,l.pista,l.certeza,l.assunto,l.sentimento,p.id AS heroi,
          f.nome AS nome, fonte.nome AS narrador FROM lembrancas l
        LEFT JOIN lembrancas anterior ON anterior.id=l.anterior AND l.origem='ouviu'
        LEFT JOIN npcs fonte ON fonte.id=anterior.npc
        LEFT JOIN fichas f ON f.id=l.pessoa
        LEFT JOIN pessoas p ON p.ficha=l.pessoa WHERE l.campanha=? AND l.npc=? ORDER BY l.id`)
        .all(this.#id,npc.npc).filter(row=>normalize(String(row.pista))===normalize(sign))
      const proof=letter?known.find(row=>row.certeza==='reconhecida' && row.heroi!==null &&
        this.#descendant(Number(row.heroi),visitor)):undefined
      const result=proof?'linhagem':known.length?'pista':'desconhecido'
      const source=proof??known[0]
      this.#db.prepare(`INSERT INTO encontros(campanha,ano,anfitriao,visitante,lembranca,sinal,carta,resultado)
        VALUES(?,?,?,?,?,?,?,?)`).run(this.#id,this.clock().year,host,visitor,source?.id??null,sign,Number(letter),result)
      let speech=letter?'Não reconheço essa história. Pode me contar mais?':'Esse sinal não me traz nenhuma lembrança.'
      if(source) {
        speech=source.narrador
          ? String(source.narrador)+' me falou desse sinal. Onde você o encontrou?'
          : 'Conheço esse sinal. Onde você o encontrou?'
      }
      if(proof) {
        speech='Então você é da família de '+proof.nome+'! A carta confirma o parentesco.'
        if(proof.assunto==='resgate' && proof.sentimento==='gratidão')
          speech+=' Nunca esqueci a história daquele resgate. Minha casa está aberta para você.'
      }
      return {result,speech}
    })
  }

  encounters() {
    return this.#db.prepare(`SELECT ano,anfitriao,visitante,sinal,carta,resultado,lembranca
      FROM encontros WHERE campanha=? ORDER BY id`).all(this.#id)
  }
}
