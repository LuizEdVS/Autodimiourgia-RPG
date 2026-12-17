import type { DatabaseSync } from 'node:sqlite'
import { Lighthouse,skills,receipt } from './lighthouse.ts'

type Ask=(label:string)=>Promise<string>
type Choose=(rows:Record<string,unknown>[],label:string)=>Promise<number>

export async function adventureMenu(db:DatabaseSync,ask:Ask,choose:Choose,resume:boolean) {
  const game=new Lighthouse(db)
  console.log('\nO FAROL DAS MARÉS  ·  Dois jogadores no mesmo terminal  ·  Farol d20')
  let id:number
  if(resume) {
    id=await choose(db.prepare(`SELECT c.id,c.nome,f.turno FROM campanhas c JOIN farol f
      ON f.campanha=c.id WHERE f.turno<6 ORDER BY c.id`).all(),'Aventura')
  } else {
    console.log('Uma campanha separada será criada. Cada nome será usado como personagem e perfil local.')
    const a=await ask('Jogador 1 · nome fictício de quem lê as marés')
    const b=await ask('Jogador 2 · nome fictício de quem pilota o barco')
    id=game.create(a,b)
  }
  console.log('Campanha',id,'· Cada herói age uma vez por cena, na ordem de entrada.')
  console.log('Comandos · ficha, diário, pausa, voltar, sair. Use 17 para retomar depois.')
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
      console.log('%s · %s\nTeste de %s · d20 + %d contra %d. Digite rolar.',hero.nome,p.acao,p.pericia,p.bonus,p.dificuldade)
    } else {
      console.log('\nVez de %s · Vida %d · Dificuldade %d',hero.nome,hero.vida,s.difficulty)
      skills.forEach((k,i)=>console.log('%d · %s  (%s +%d)',i+1,s.scene.options[i],k,hero[k]))
      console.log('Escolha 1, 2 ou 3. Você pode acrescentar uma descrição depois do número.')
    }
    const line=await ask(s.pausa?'Pausa':s.pending?'Dado':'Ação')
    const command=line.toLowerCase()
    if(command==='sair') return
    if(s.pausa) {
      if(command==='voltar') game.pause(id,false)
      continue
    }
    if(command==='pausa') { game.pause(id,true); continue }
    if(command==='ficha') { console.table(s.heroes); continue }
    if(command==='diário'||command==='diario') { console.table(game.game.journal(id)); continue }
    if(command==='rolar' && s.pending) {
      const {check}=game.roll(id,hero.id,s.pending.pedido)
      console.log('\n'+receipt(check)+'\n'+check.efeito)
      continue
    }
    const choice=/^([123])(?:\s+(.+))?$/.exec(line)
    if(choice && !s.pending) {
      game.request(id,hero.id,skills[Number(choice[1])-1],choice[2])
    } else console.log('Comando indisponível. Nenhuma ação registrada.')
  }
}
