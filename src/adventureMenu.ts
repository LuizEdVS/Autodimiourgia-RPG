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
  const apiKey=process.env.OPENAI_API_KEY?.trim()??''
  const explain=()=>{
    console.log('IA opcional · A API da OpenAI pode gerar cobrança. Envia a cena, o papel do herói, a ação escrita, o resultado e o efeito anterior.')
    console.log('Use só dados fictícios. Cada tentativa reserva US$ 0,01 do limite estimado, mesmo em caso de falha.')
  }
  function spending(){
    const u=usage(game,id)
    console.log('IA · '+u.attempts+'/'+u.limit+' tentativas · estimativa medida US$ '+u.dollars.toFixed(6)+' · sem medição '+u.unknown)
  }
  if(mode==='17') {
    id=await choose(db.prepare(`SELECT c.id,c.nome,f.turno FROM campanhas c JOIN farol f
      ON f.campanha=c.id WHERE f.turno<6 AND NOT EXISTS (SELECT 1 FROM mesas_discord d WHERE d.campanha=c.id AND d.encerrada=0) ORDER BY c.id`).all(),'Aventura')
    console.log(new Sessions(db).summary(id))
    const run=game.state(id)
    if(apiKey && run.chamadas<run.teto) {
      explain()
      spending()
      active=(await ask('Digite IA para reativar ou LOCAL para seguir offline')).toUpperCase()==='IA'
    }
  } else {
    let limit=0
    if(mode==='18') {
      if(!apiKey) {
        console.log('OPENAI_API_KEY ausente. Escolha 16 para jogar sem IA. Nunca digite a chave no menu.')
        return
      }
      explain()
      limit=Number(await ask('Limite estimado em centavos de dólar de 1 a 6, ou 0 para cancelar'))
      if(limit===0) return
      if(!Number.isInteger(limit)||limit<1||limit>6) throw Error('Limite inválido.')
      active=true
    }
    console.log('Uma campanha separada será criada. Cada nome será usado como personagem e perfil local.')
    const a=await ask('Jogador 1 · nome fictício de quem lê as marés')
    const b=await ask('Jogador 2 · nome fictício de quem pilota o barco')
    id=game.create(a,b,limit)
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
        console.log('O mestre está narrando…')
        const story=await narrate(game,id,check.pedido,apiKey)
        console.log(story?'Mestre IA · '+story:'Narração local mantida. O resultado já está salvo.')
        spending()
        if(game.state(id).chamadas>=s.teto) {
          active=false
          console.log('Limite da sessão alcançado. A mesa continua no modo local.')
        }
      }
      continue
    }
    const choice=interpret(line)
    if(s.pending) console.log('Teste já solicitado. Digite rolar para confirmar.')
    else if(choice) game.request(id,hero.id,choice.skill,choice.description)
    else console.log(clarify)
  }
}
