import { DatabaseSync } from 'node:sqlite'
import { atomic } from './schema.ts'

type Access = 'individual' | 'mesa' | 'mestre'
type Change = { item:string, quantidade:number } | { vida:number }
type Action = {
  campanha:number, sessao:number, ator:number, chave:string,
  texto:string, acesso:Access, mudanca?:Change,
  cena?: { lugar:string, data:string, descricao:string }
}

function field(value:string) {
  if (typeof value !== 'string' || !value.trim() || value.length>2000 || /[\x00-\x1f\x7f]/.test(value))
    throw Error('Informe um texto válido de até 2.000 caracteres.')
  return value.trim()
}

function integer(value:number) {
  if (!Number.isSafeInteger(value)) throw Error('Número inteiro inválido.')
  return value
}

function change(input?:Change) {
  if (!input) return null
  if ('vida' in input) {
    if (integer(input.vida)<0) throw Error('A vida não pode ser negativa.')
    return {vida:input.vida}
  }
  if (!integer(input.quantidade)) throw Error('A quantidade deve ser diferente de zero.')
  return {item:field(input.item),quantidade:input.quantidade}
}

// A autorização de usuários será feita na integração com o Discord.
// O processo local é do responsável pelo banco. Cada consulta seleciona um único público.
export class Campaigns {
  #db:DatabaseSync

  constructor(db:DatabaseSync) {
    this.#db=db
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
  }

  player(name:string) {
    return Number(this.#db.prepare('INSERT INTO jogadores(nome) VALUES (?)').run(field(name)).lastInsertRowid)
  }

  players() { return this.#db.prepare('SELECT id,nome FROM jogadores ORDER BY id').all() }

  create(name:string, world:string, system:string, version:string) {
    const db=this.#db
    return atomic(db,()=>{
      const universe=db.prepare('INSERT INTO universos(nome) VALUES (?)').run(field(world)).lastInsertRowid
      const values=[field(system),field(version)]
      db.prepare('INSERT INTO sistemas(nome,versao) VALUES (?,?) ON CONFLICT DO NOTHING').run(...values)
      const rules=db.prepare('SELECT id FROM sistemas WHERE nome=? AND versao=?').get(...values)!
      const id=Number(db.prepare('INSERT INTO campanhas(nome,universo,sistema) VALUES (?,?,?)')
        .run(field(name),universe,rules.id).lastInsertRowid)
      db.prepare('INSERT INTO temporadas VALUES (?,1)').run(id)
      const session=db.prepare('INSERT INTO sessoes(campanha,temporada,numero) VALUES (?,1,1)').run(id).lastInsertRowid
      db.prepare('INSERT INTO cenas VALUES (?,?,?,?,?)').run(id,session,'Início','Dia 1','A aventura vai começar.')
      return id
    })
  }

  list() {
    return this.#db.prepare(`SELECT c.id,c.nome,u.nome AS universo,s.nome AS sistema,s.versao
      FROM campanhas c JOIN universos u ON u.id=c.universo JOIN sistemas s ON s.id=c.sistema ORDER BY c.id`).all()
  }

  scene(campaign:number) {
    const row=this.#db.prepare(`SELECT c.*,s.temporada,s.numero FROM cenas c
      JOIN sessoes s ON c.sessao=s.id WHERE c.campanha=?`).get(campaign)
    if (!row) throw Error('Campanha inexistente.')
    return row
  }

  advance(campaign:number,expectedSession:number,newSeason=false) {
    const db=this.#db
    return atomic(db,()=>{
      const current=this.scene(campaign)
      if (current.sessao!==expectedSession) throw Error('Sessão desatualizada.')
      if (db.prepare('SELECT 1 FROM farol WHERE campanha=? AND etapa<3').get(campaign))
        throw Error('Conclua O Farol das Marés antes de avançar a sessão.')
      const season=Number(current.temporada)+(newSeason?1:0)
      if(newSeason) db.prepare('INSERT INTO temporadas VALUES (?,?)').run(campaign,season)
      const session=db.prepare('INSERT INTO sessoes(campanha,temporada,numero) VALUES (?,?,?)')
        .run(campaign,season,newSeason?1:Number(current.numero)+1).lastInsertRowid
      db.prepare('UPDATE cenas SET sessao=? WHERE campanha=?').run(session,campaign)
      return Number(session)
    })
  }

  character(campaign:number,player:number,name:string,hp:number) {
    if (integer(hp)<0) throw Error('Vida inválida.')
    return Number(this.#db.prepare('INSERT INTO fichas(campanha,jogador,nome,vida) VALUES (?,?,?,?)')
      .run(campaign,player,field(name),hp).lastInsertRowid)
  }

  characters(campaign:number) {
    return this.#db.prepare('SELECT id,nome,jogador,vida FROM fichas WHERE campanha=? ORDER BY id').all(campaign)
  }

  sheet(campaign:number,actor:number) {
    const row=this.#db.prepare('SELECT * FROM fichas WHERE campanha=? AND id=?').get(campaign,actor)
    if (!row) throw Error('Personagem fora desta campanha.')
    const items=this.#db.prepare('SELECT nome,quantidade FROM itens WHERE ficha=? ORDER BY nome').all(actor)
    return {id:row.id,campanha:row.campanha,jogador:row.jogador,nome:row.nome,vida:row.vida,itens:items}
  }

  #apply(actor:number,delta:ReturnType<typeof change>) {
    const db=this.#db
    if (!delta) return
    if ('vida' in delta) {
      db.prepare('UPDATE fichas SET vida=? WHERE id=?').run(delta.vida!,actor)
      return
    }
    const old=db.prepare('SELECT quantidade FROM itens WHERE ficha=? AND nome=?').get(actor,delta.item)
    const total=integer(Number(old?.quantidade??0)+delta.quantidade)
    if (total<0) throw Error('Quantidade insuficiente no inventário.')
    if (total===0) db.prepare('DELETE FROM itens WHERE ficha=? AND nome=?').run(actor,delta.item)
    else db.prepare(`INSERT INTO itens VALUES (?,?,?) ON CONFLICT(ficha,nome)
      DO UPDATE SET quantidade=excluded.quantidade`).run(actor,delta.item,total)
  }

  record(a:Action) {
    const db=this.#db
    if (!['mesa','individual','mestre'].includes(a.acesso)) throw Error('Visibilidade inválida.')
    if (a.acesso!=='mesa' && (a.cena||a.mudanca)) throw Error('Notas privadas não alteram a cena ou a ficha.')
    const scene=a.cena ? {lugar:field(a.cena.lugar),data:field(a.cena.data),descricao:field(a.cena.descricao)} : null
    const delta=change(a.mudanca)
    const payload=JSON.stringify({scene,delta})
    const key=field(a.chave), text=field(a.texto)
    return atomic(db,()=>{
      const previous=db.prepare('SELECT * FROM eventos WHERE campanha=? AND chave=?').get(a.campanha,key)
      if (previous) {
        if (previous.ator!==a.ator || previous.sessao!==a.sessao || previous.acesso!==a.acesso ||
            previous.texto!==text || previous.mudanca!==payload)
          throw Error('A mesma chave foi usada para outra ação.')
        return {ordem:Number(previous.ordem),repetido:true}
      }
      const current=this.scene(a.campanha)
      if (current.sessao!==a.sessao) throw Error('Sessão desatualizada.')
      this.sheet(a.campanha,a.ator)
      const event=db.prepare(`INSERT INTO eventos(campanha,chave,sessao,ator,lugar,data_jogo,texto,acesso,mudanca)
        VALUES(?,?,?,?,?,?,?,?,?)`).run(a.campanha,key,a.sessao,a.ator,
        scene?.lugar??current.lugar,scene?.data??current.data_jogo,text,a.acesso,payload)
      this.#apply(a.ator,delta)
      if (scene) db.prepare('UPDATE cenas SET lugar=?,data_jogo=?,descricao=? WHERE campanha=?')
        .run(scene.lugar,scene.data,scene.descricao,a.campanha)
      return {ordem:Number(event.lastInsertRowid),repetido:false}
    })
  }

  journal(campaign:number,access:Access='mesa',actor?:number) {
    if (access==='individual') this.sheet(campaign,actor??-1)
    return this.#db.prepare(`SELECT s.temporada,s.numero AS sessao,f.nome AS personagem,e.ano,e.lugar,e.data_jogo,
      e.texto || coalesce(' · Mestre IA · ' || t.narracao,'') AS texto
      FROM eventos e LEFT JOIN testes_farol t ON t.campanha=e.campanha AND e.chave='farol-'||t.pedido
      JOIN sessoes s ON s.id=e.sessao JOIN fichas f ON f.id=e.ator
      WHERE e.campanha=? AND e.acesso=? AND (e.acesso<>'individual' OR e.ator=?) ORDER BY e.ordem`)
      .all(campaign,access,actor??null)
  }
}
