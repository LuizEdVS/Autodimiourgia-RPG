import type { DatabaseSync } from 'node:sqlite'
import { atomic } from './schema.ts'

// Todos os valores persistidos estão em centavos de real. Uma única linha por
// pedido alimenta os três totais. Uma reserva incerta continua comprometida.
export type Limits={
  exchange:number, campaign:number, session:number, agents:Record<string,number>, simulation:boolean
}
export const master='mestre'
const maximum=99_999_999
function validate(value:number) {
  if(!Number.isSafeInteger(value)||value<0||value>maximum) throw Error('Valor fora do intervalo permitido.')
}
export function cents(text:string) {
  const match=/^(\d{1,6})(?:[,.](\d{1,2}))?$/.exec(text.trim())
  if(!match) throw Error('Use reais com até duas casas decimais, por exemplo 0,30.')
  return Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'))
}
export function reais(value:number) {
  return 'R$ '+(value/100).toFixed(2).replace('.',',')
}

// O Farol reserva US$ 0,01 por tentativa. Arredondar para cima separadamente.
export function attemptCost(exchange:number) {
  validate(exchange)
  if(!exchange) throw Error('A cotação deve ser positiva.')
  return Math.ceil(exchange/100)
}

export function configure(db:DatabaseSync,id:number,limits:Limits) {
  const amount=attemptCost(limits.exchange)
  validate(limits.campaign)
  validate(limits.session)
  if(!Object.hasOwn(limits.agents,master)) throw Error('Informe o limite do mestre.')
  atomic(db,()=>{
    db.prepare('INSERT INTO orcamentos(campanha,cotacao,total,por_sessao,simulado) VALUES (?,?,?,?,?)')
      .run(id,limits.exchange,limits.campaign,limits.session,Number(limits.simulation))
    for(const [agent,limit] of Object.entries(limits.agents)) {
      if(!/^[a-z][a-z0-9_-]{0,39}$/.test(agent)) throw Error('Identificador de agente inválido.')
      validate(limit)
      db.prepare('INSERT INTO limites_agentes VALUES (?,?,?)').run(id,agent,limit)
    }
    // A retomada de uma campanha anterior à versão 8 inclui as tentativas já feitas.
    db.prepare(`INSERT INTO reservas(campanha,sessao,agente,pedido,valor)
      SELECT f.campanha,f.sessao,?,t.pedido,? FROM farol f JOIN testes_farol t ON t.campanha=f.campanha
      WHERE f.campanha=? AND t.reservado=1`).run(master,amount,id)
  })
}

export function budget(db:DatabaseSync,id:number,session:number,agent=master) {
  const row=db.prepare(`SELECT o.cotacao,o.simulado,o.criado,o.total,o.por_sessao,a.teto,
    coalesce(sum(r.valor),0) AS campanha,
    coalesce(sum(r.valor) FILTER (WHERE r.sessao=s.id),0) AS sessao,
    coalesce(sum(r.valor) FILTER (WHERE r.agente=a.agente),0) AS agente
    FROM orcamentos o JOIN sessoes s ON s.campanha=o.campanha AND s.id=?
    JOIN limites_agentes a ON a.campanha=o.campanha AND a.agente=?
    LEFT JOIN reservas r ON r.campanha=o.campanha
    WHERE o.campanha=? GROUP BY o.campanha`).get(session,agent,id)
  if(!row) return
  const scope=(name:string,used:number,limit:number)=>{
    const remaining=Math.max(0,limit-used)
    return {name,used,limit,remaining,low:remaining*5<=limit}
  }
  const scopes=[
    scope('sessão',Number(row.sessao),Number(row.por_sessao)),
    scope('campanha',Number(row.campanha),Number(row.total)),
    scope('agente '+agent,Number(row.agente),Number(row.teto))
  ]
  const exchange=Number(row.cotacao)
  return {scopes,exchange,date:String(row.criado),simulation:!!row.simulado,attempt:attemptCost(exchange),
    available:Math.min(...scopes.map(s=>s.remaining))}
}

export function reserveCost(db:DatabaseSync,id:number,session:number,agent:string,key:string,amount:number) {
  validate(amount)
  if(!amount || !key.trim()) throw Error('Reserva inválida.')
  return atomic(db,()=>{
    const plan=budget(db,id,session,agent)
    if(!plan || plan.available<amount) return false
    const result=db.prepare(`INSERT INTO reservas(campanha,sessao,agente,pedido,valor)
      VALUES (?,?,?,?,?) ON CONFLICT(campanha,pedido) DO NOTHING`).run(id,session,agent,key,amount)
    return result.changes===1
  })
}

// Só para ensaio. A voz local não consulta nem consome saldo.
export function simulateAudio(db:DatabaseSync,id:number,session:number,agent:'transcricao'|'narracao',
  key:string,seconds:number,centsPerMinute:number) {
  if(!budget(db,id,session,agent)?.simulation||!key.trim()) return false
  validate(seconds)
  validate(centsPerMinute)
  if(!seconds||!centsPerMinute) return false
  return reserveCost(db,id,session,agent,'audio-'+agent+'-'+key,Math.ceil(seconds*centsPerMinute/60))
}
