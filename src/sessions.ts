import type { DatabaseSync } from 'node:sqlite'
import { Campaigns } from './campaigns.ts'
import { Lighthouse } from './lighthouse.ts'
import { atomic } from './schema.ts'

// Apenas desfechos publicados, sem consultar as condições de um convite.
export function legacy(db:DatabaseSync,campaign:number,session:number) {
  return db.prepare(`SELECT e.texto FROM eventos e JOIN participacoes p ON p.evento=e.ordem
    WHERE e.campanha=? AND e.sessao=? AND e.acesso='mesa' AND p.estado='concluida'
    ORDER BY e.ordem`).all(campaign,session).map(row=>String(row.texto))
}

export class Sessions {
  db:DatabaseSync
  game:Campaigns
  constructor(db:DatabaseSync) {
    this.db=db
    this.game=new Campaigns(db)
  }
  list(id:number) {
    return this.db.prepare(`SELECT s.id,s.temporada,s.numero,COUNT(e.ordem) AS ações
      FROM sessoes s LEFT JOIN eventos e ON s.id=e.sessao AND e.acesso='mesa'
      WHERE s.campanha=? GROUP BY s.id ORDER BY s.id DESC`).all(id)
  }

  // A recapitulação não consulta o painel privado, nem inclui o texto de ações ainda não confirmadas.
  summary(id:number,session?:number) {
    return atomic(this.db,()=>{
      const current=this.game.scene(id)
      const target=session??Number(current.sessao)
      const info=this.db.prepare('SELECT temporada,numero FROM sessoes WHERE campanha=? AND id=?').get(id,target)
      if(!info) throw Error('Sessão fora da campanha.')
      const rows=this.db.prepare(`SELECT f.nome,e.texto FROM eventos e JOIN fichas f ON f.id=e.ator
        WHERE e.campanha=? AND e.sessao=? AND e.acesso='mesa' ORDER BY e.ordem DESC LIMIT 3`).all(id,target)
      const lines=['Temporada '+info.temporada+' · Sessão '+info.numero+' · Resumo da mesa']
      const previous=this.db.prepare('SELECT max(id) AS id FROM sessoes WHERE campanha=? AND id<?').get(id,target)
      if(previous?.id) {
        const events=legacy(this.db,id,Number(previous.id))
        if(events.length) lines.push('Legado da sessão anterior',...events)
      }
      for(const row of rows.reverse()) lines.push(row.nome+' — '+row.texto)
      if(!rows.length) lines.push('Nenhuma ação pública nesta sessão.')
      if(target!==current.sessao) return lines.join('\n')
      const farol=this.db.prepare('SELECT etapa FROM farol WHERE campanha=? AND sessao=?').get(id,target)
      if(farol && Number(farol.etapa)<3) {
        const s=new Lighthouse(this.db).state(id)
        const test=s.pending
        lines.push('Retomada · '+s.scene.title+' · Vez de '+s.hero.nome)
        lines.push(test?'Aguarda rolagem · '+test.pericia+' · d20 + '+test.bonus+' contra '+test.dificuldade:
          'Aguarda escolha de ação.')
        lines.push(s.pausa?'Em pausa · Use 17 e digite voltar.':'Use 17 para continuar.')
      } else {
        lines.push((farol?'Fim da aventura':'Retomada')+' · '+current.lugar+' · '+current.data_jogo)
        if(!String(rows.at(-1)?.texto??'').endsWith(String(current.descricao))) lines.push(String(current.descricao))
      }
      return lines.join('\n')
    })
  }

  pending(id:number) {
    return this.db.prepare(`SELECT p.id,s.temporada,s.numero AS sessao,p.texto FROM pendencias p
      JOIN sessoes s ON s.id=p.sessao WHERE p.campanha=? AND p.resolvida=0 ORDER BY p.id`).all(id)
  }
  add(id:number,text:string) {
    if(!text.trim()||text.length>2000||/[\p{Cc}\p{Cf}]/u.test(text)) throw Error('Use uma linha de até 2.000 caracteres.')
    const result=this.db.prepare('INSERT INTO pendencias(campanha,sessao,texto) SELECT campanha,sessao,? FROM cenas WHERE campanha=?')
      .run(text.trim(),id)
    if(!result.changes) throw Error('Campanha inexistente.')
    return Number(result.lastInsertRowid)
  }
  resolve(id:number,task:number) {
    const saved=this.db.prepare('UPDATE pendencias SET resolvida=1 WHERE campanha=? AND id=? AND resolvida=0').run(id,task)
    if(!saved.changes) throw Error('Pendência indisponível nesta campanha.')
  }
}

export async function sessionMenu(db:DatabaseSync,id:number,ask:(label:string)=>Promise<string>,
  choose:(rows:Record<string,unknown>[],label:string)=>Promise<number>) {
  const sessions=new Sessions(db)
  console.log(sessions.summary(id))
  const option=await ask('1 Histórico de sessões   2 Pendências privadas   0 Voltar')
  if(option==='1') {
    const session=await choose(sessions.list(id),'Sessão')
    console.log(sessions.summary(id,session))
  }
  if(option!=='2'||await ask('Conteúdo reservado. Digite PRIVADO apenas se estiver sozinho')!=='PRIVADO') return
  for(;;) {
    const rows=sessions.pending(id)
    if(rows.length) console.table(rows)
    else console.log('Nenhuma pendência aberta.')
    const task=await ask('1 Adicionar   2 Resolver   0 Voltar')
    if(task==='0') return
    if(task==='1') sessions.add(id,await ask('Lembrete privado para o mestre'))
    if(task==='2') sessions.resolve(id,await choose(rows,'Pendência'))
  }
}
