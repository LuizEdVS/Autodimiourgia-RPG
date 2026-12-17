import { DatabaseSync } from 'node:sqlite'
import { Campaigns } from './campaigns.ts'
import { Generations } from './generations.ts'
import { Memories } from './memories.ts'
import { upgrade } from './schema.ts'

export function legacyDemo() {
  const db=new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA user_version=1')
    upgrade(db,'',false)
    const game=new Campaigns(db)
    for(const told of [true,false]) {
      const c=game.create('Vale','Serra','Demo','1')
      const g=new Generations(db,c)
      const m=new Memories(db,c)
      const hero=game.character(c,game.player('Viajante'),'Ari',10)
      const bento=m.create('Bento'), lia=m.create('Lia')
      const ari=g.people().find(p=>p.ficha===hero)!
      const elder=g.people().find(p=>p.npc===bento)!
      const daughter=g.people().find(p=>p.npc===lia)!
      g.configure(ari.id,26)
      g.configure(elder.id,70,85)
      g.configure(daughter.id,31)
      g.link(elder.id,daughter.id,'filiação')
      g.mortality(true)
      const event=game.record({campanha:c,sessao:Number(game.scene(c).sessao),ator:hero,
        chave:'ponte',texto:'Ari salvou Bento na enchente.',acesso:'mestre'}).ordem
      const memory=m.observe(bento,event,{assunto:'resgate',alvo:'autor',pista:'medalhão de cobre',
        confianca:100,sentimento:'gratidão'})
      const send={identidade:true,pista:true,confianca:90,sentimento:'gratidão'} as const
      const story=told?m.tell(bento,memory,lia,send):null
      console.log(told?'\nVILA A · Bento contou a Lia quem o salvou.':'\nVILA B · Bento guardou segredo.')
      g.planBirth(ari.id,'Noa',2)
      g.planBirth(daughter.id,'Rosa',4)
      for(const line of g.advanceTo(10)) console.log(line)
      const rosa=g.people().find(p=>p.nome==='Rosa')!
      const noa=g.people().find(p=>p.nome==='Noa')!
      if(story!==null) m.tell(lia,story,rosa.npc!,send)
      console.log(story?'Ano 10 · Lia contou a Rosa a história do medalhão.':'Ano 10 · Rosa cresceu sem ouvir a história.')
      for(const line of g.advanceTo(30)) console.log(line)
      console.log('Ano 30 · Rosa, agora com '+g.person(rosa.id).idade+' anos, recebe Noa, descendente de Ari.')
      console.log('Rosa ao ver o medalhão — '+g.encounter(rosa.id,noa.id,'medalhão de cobre').speech)
      console.log('Rosa ao ler a carta da família — '+g.encounter(rosa.id,noa.id,'medalhão de cobre',true).speech)
    }
  } finally { db.close() }
}
