import { DatabaseSync } from 'node:sqlite'
import { Campaigns } from './campaigns.ts'
import { Memories,speak } from './memories.ts'
import { upgrade } from './schema.ts'

export function memoryDemo() {
  const db=new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA user_version=1')
    upgrade(db,'',false)
    const game=new Campaigns(db)
    for(const seen of [true,false]) {
      const campaign=game.create('Vila do Cedro','Serra','Demo','1')
      const actor=game.character(campaign,game.player('Viajante'),'Ari',10)
      const memory=new Memories(db,campaign)
      const [bento,lia,rosa,nilo]=['Bento','Lia','Rosa','Nilo'].map(name=>memory.create(name))
      const base={campanha:campaign,sessao:Number(game.scene(campaign).sessao),ator:actor,acesso:'mestre' as const}
      const rescue=game.record({...base,chave:'resgate',texto:'Ari resgatou Bento na ponte.'})
      const theft=game.record({...base,chave:'furto',texto:'Ari pegou a bolsa de Nilo.'})
      const first=memory.observe(bento,rescue.ordem,{alvo:'autor',pista:'medalhão de cobre',assunto:'resgate',confianca:100,sentimento:'gratidão'})
      if(seen) {
        const second=memory.tell(bento,first,lia,{identidade:true,pista:true,confianca:90,sentimento:'gratidão'})
        memory.tell(lia,second,rosa,{identidade:false,pista:true,confianca:80})
        memory.observe(nilo,theft.ordem,{alvo:'autor',assunto:'furto',pista:'rosto conhecido',confianca:95,sentimento:'rancor'})
      } else {
        memory.observe(nilo,theft.ordem,{alvo:'ninguém',assunto:'desaparecimento',confianca:100})
      }
      console.log(seen?'\nVILA A · Bento contou. Nilo viu o furto.':'\nVILA B · Bento guardou segredo. Nilo só percebeu a falta.')
      for(const npc of memory.list()) {
        const known=memory.perspective(Number(npc.id))
        console.log(npc.nome+' — '+(known.length?speak(known[0]):'[Sem lembrança do ocorrido]'))
      }
    }
  } finally {db.close()}
}
