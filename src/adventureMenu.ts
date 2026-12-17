import { atomic } from './schema.ts'
import { attemptCost,budget,cents,configure,master,reais,type Limits } from './budget.ts'
import { clarify,interpret } from './actions.ts'
import { Sessions } from './sessions.ts'
import type { DatabaseSync } from 'node:sqlite'
import { Lighthouse,skills,receipt } from './lighthouse.ts'
import { narrate,usage } from './narrator.ts'

type Ask=(label:string)=>Promise<string>
type Choose=(rows:Record<string,unknown>[],label:string)=>Promise<number>

export async function adventureMenu(db:DatabaseSync,ask:Ask,choose:Choose,mode:string) {
  const game=new Lighthouse(db)
  console.log('\nO FAROL DAS MARÉS  ·  Dois jogadores no mesmo terminal  ·  Farol d20')
  let id:number
  let active=false
  let simulation=mode==='23'
  const apiKey=process.env.OPENAI_API_KEY?.trim()??''
  async function readLimits():Promise<Limits> {
    console.log('Orçamento em reais · Use vírgula ou ponto. Zero bloqueia chamadas. Limites fixos nesta aventura.')
    const exchange=cents(await ask('Cotação em R$ de US$ 1 · exemplo 5,50'))
    console.log('Reserva por tentativa · '+reais(attemptCost(exchange)))
    const session=cents(await ask('Limite da sessão em R$'))
    const campaign=cents(await ask('Limite da campanha em R$'))
    const agent=cents(await ask('Limite do agente mestre nesta campanha em R$'))
    return {exchange,session,campaign,agents:{[master]:agent},simulation}
  }
  const explain=()=>{
    console.log('IA opcional · A API da OpenAI pode gerar cobrança. Envia a cena, o papel do herói, a ação escrita, o resultado e o efeito anterior.')
    console.log('Use só dados fictícios. Cada tentativa reserva US$ 0,01 do limite estimado, mesmo em caso de falha.')
  }
  function spending(){
    const u=usage(game,id)
    const plan=budget(db,id,game.state(id).sessao)
    console.log((simulation?'SIMULAÇÃO · Sem cobrança':'IA')+' · '+u.attempts+'/'+u.limit+
      ' tentativas · estimativa por tokens US$ '+u.estimate(100).toFixed(6)+' · sem medição '+u.unknown)
    if(!plan) return
    console.log('Cotação manual de '+plan.date+' UTC · US$ 1 = '+reais(plan.exchange)+
      ' · estimativa por tokens R$ '+u.estimate(plan.exchange).toFixed(6).replace('.',','))
    console.log('Reserva por tentativa · '+reais(plan.attempt)+' · Os três limites compartilham as mesmas reservas.')
    for(const s of plan.scopes) {
      console.log(s.name+' · reservado '+reais(s.used)+' de '+reais(s.limit)+' · saldo '+reais(s.remaining))
      if(s.low || s.remaining<=plan.attempt) console.log('Aviso de saldo baixo · '+s.name)
    }
    if(active && (u.attempts>=u.limit || plan.available<plan.attempt)) {
      active=false
      const blocked=plan.scopes.filter(s=>s.remaining<plan.attempt).map(s=>s.name)
      console.log((u.attempts>=u.limit?'Limite da sessão alcançado.':'Próxima chamada bloqueada · '+blocked.join(', ')+'.')+
        ' A mesa continua no modo local.')
    }
  }
  if(mode==='17') {
    id=await choose(db.prepare(`SELECT c.id,c.nome,f.turno,coalesce(o.simulado,0) AS simulacao FROM campanhas c JOIN farol f
      ON f.campanha=c.id LEFT JOIN orcamentos o ON o.campanha=c.id
      WHERE f.turno<6 AND NOT EXISTS (SELECT 1 FROM mesas_discord d WHERE d.campanha=c.id AND d.encerrada=0) ORDER BY c.id`).all(),'Aventura')
    console.log(new Sessions(db).summary(id))
    const run=game.state(id)
    const plan=budget(db,id,run.sessao)
    simulation=!!plan?.simulation
    if(plan && !simulation) spending()
    if(simulation) active=true
    else if(apiKey && run.chamadas<run.teto && (!plan || plan.available>=plan.attempt)) {
      explain()
      active=(await ask('Digite IA para reativar ou LOCAL para seguir offline')).toUpperCase()==='IA'
      if(active && !plan) {
        console.log('Partida anterior · as tentativas anteriores também serão reservadas.')
        configure(db,id,await readLimits())
      }
    }
    if(simulation || (active && !plan)) spending()
    if(!active && !simulation) console.log('A narração local está ativa.')
  } else {
    let limit=0
    let limits:Limits|undefined
    if(mode==='18'||simulation) {
      if(simulation) console.log('SIMULAÇÃO · Sem rede, sem cobrança. Narração local e consumo fictício.')
      else {
        if(!apiKey) {
          console.log('OPENAI_API_KEY ausente. Escolha 16 para jogar sem IA. Nunca digite a chave no menu.')
          return
        }
        explain()
      }
      limit=Number(await ask('Tentativas de 1 a 6, ou 0 para cancelar'))
      if(limit===0) return
      if(!Number.isInteger(limit)||limit<1||limit>6) throw Error('Limite inválido.')
      limits=await readLimits()
      active=true
    }
    console.log('Uma campanha separada será criada. Cada nome será usado como personagem e perfil local.')
    const a=await ask('Jogador 1 · nome fictício de quem lê as marés')
    const b=await ask('Jogador 2 · nome fictício de quem pilota o barco')
    id=atomic(db,()=>{
      const created=game.create(a,b,limit)
      if(limits) configure(db,created,limits)
      return created
    })
    if(limits) spending()
  }
  console.log('Campanha',id,'· Cada herói age uma vez por cena, na ordem de entrada.')
  console.log('Comandos · regras, ficha, resumo, diário, custo, local, pausa, voltar, sair. Use 17 para retomar depois.')
  let shown=-1
  for(;;) {
    const s=game.state(id)
    if(!s.scene) {
      console.log('\nFim da aventura · Abra a campanha em 2 e consulte o diário em 6.')
      return
    }
    if(!s.pausa && shown!==Math.floor(s.turno/2)) {
      shown=Math.floor(s.turno/2)
      console.log('\nCena '+(shown+1)+'/3 · '+s.scene.title+'\n'+s.scene.intro)
      if(s.turno%2) console.log('Última ação · '+s.history.at(-1)!.efeito)
    }
    const hero=s.hero
    if(s.pausa) console.log('Em pausa. Somente voltar e sair têm efeito.')
    else if(s.pending) {
      const p=s.pending
      console.log('%s · %s\nTeste de %s · d20 + %d contra %d. Digite rolar ou corrigir.',hero.nome,p.acao,p.pericia,p.bonus,p.dificuldade)
    } else {
      console.log('\nVez de %s · Vida %d · Dificuldade %d',hero.nome,hero.vida,s.difficulty)
      skills.forEach((k,i)=>console.log('%d · %s  (%s +%d)',i+1,s.scene.options[i],k,hero[k]))
      console.log('Descreva uma ação ou escolha 1, 2 ou 3. Exemplo · Examino as pistas.')
    }
    const line=await ask(s.pausa?'Pausa':s.pending?'Dado':'Ação')
    const command=line.toLowerCase()
    if(command==='sair') return
    if(s.pausa) {
      if(command==='voltar') game.pause(id,false)
      continue
    }
    if(command==='pausa') { game.pause(id,true); continue }
    if(command==='regras') {
      console.log('Farol d20 · Digite o número da manobra e depois rolar. Empatar com a dificuldade já é sucesso.')
      console.log('Uma vitória no cais facilita o combate. Cada falha na torre custa um ponto de vida.')
      console.log('Romper as duas correntes facilita o resgate. O final depende do resgate e do total de sucessos.')
      continue
    }
    if(command==='resumo') { console.log(new Sessions(db).summary(id)); continue }
    if(command==='custo') { spending(); continue }
    if(command==='local') { active=false; console.log('A narração local está ativa.'); continue }
    if(command==='ficha') { console.table(s.heroes); continue }
    if(command==='diário'||command==='diario') { console.table(game.game.journal(id)); continue }
    if(command==='corrigir' && s.pending) {
      game.cancel(id,hero.id,s.pending.pedido)
      continue
    }
    if(command==='rolar' && s.pending) {
      const {check,repeated}=game.roll(id,hero.id,s.pending.pedido)
      console.log('\n'+receipt(check)+'\n'+check.efeito)
      if(active && !repeated) {
        console.log(simulation?'Simulando a narração…':'O mestre está narrando…')
        const story=await narrate(game,id,check.pedido,simulation?'':apiKey)
        console.log(story?(simulation?'Mestre simulado · ':'Mestre IA · ')+story:'Narração local mantida. O resultado já está salvo.')
        spending()
      }
      continue
    }
    const choice=interpret(line)
    if(s.pending) console.log('Teste já solicitado. Digite rolar para confirmar.')
    else if(choice) game.request(id,hero.id,choice.skill,choice.description)
    else console.log(clarify)
  }
}
