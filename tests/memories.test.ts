import test, {type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { join,dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { existsSync,mkdtempSync,readdirSync,rmSync } from 'node:fs'
import { app,initialize } from '../src/storage.ts'
import { Campaigns } from '../src/campaigns.ts'
import { schemaV2,upgrade } from '../src/schema.ts'
import { Memories,speak } from '../src/memories.ts'

const rescue={assunto:'resgate',alvo:'autor',pista:'medalhão',confianca:97,sentimento:'gratidão'} as const
const share={identidade:true,pista:true,confianca:90} as const
const unseen={assunto:'desaparecimento',alvo:'ninguém',confianca:100} as const
const disguised={assunto:'furto',alvo:'ninguém',pista:'capa azul',confianca:80} as const

function directory(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'memoria-rpg-'))
  t.after(()=>{
    if(dirname(root)===tmpdir() && root.startsWith(join(tmpdir(),'memoria-rpg-')))
      rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  return root
}

function scenario(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('PRAGMA user_version=1')
  upgrade(db,'',false)
  const game=new Campaigns(db)
  const campaign=game.create('Vale','Serra','A','1')
  const m=new Memories(db,campaign)
  const hero=game.character(campaign,game.player('Operador fictício'),'Ari',10)
  const other=game.character(campaign,game.player('Outra pessoa'),'Sol',10)
  const [bento,lia,rosa,nilo]=['Bento','Lia','Rosa','Nilo'].map(n=>m.create(n))
  const base={campanha:campaign,sessao:Number(game.scene(campaign).sessao),ator:hero,acesso:'mestre' as const}
  const event=game.record({...base,chave:'e1',texto:'Ari agiu em segredo, perto da gruta.'}).ordem
  return {db,game,campaign,m,hero,other,bento,lia,rosa,nilo,event,base}
}

test('resgate transmitido em duas gerações guarda fonte imediata e só o detalhe contado',t=>{
  const {m,bento,lia,rosa,event,hero}=scenario(t)
  const origin=m.observe(bento,event,rescue)
  const heard=m.tell(bento,origin,lia,{...share,sentimento:'gratidão'})
  m.tell(lia,heard,rosa,{...share,identidade:false})
  assert.deepEqual(m.attitude(lia,{pessoa:hero}),['gratidão'])
  const story=m.perspective(rosa)[0]
  assert.equal(story.narrador,'Lia')
  assert.equal(story.pista,'medalhão')
  assert.match(speak(story),/\?$/)
  assert.doesNotMatch(JSON.stringify(story),/Ari|Bento|gruta|Operador|evento/)
  assert.deepEqual(m.attitude(rosa,{pessoa:hero}),[])
})
test('nenhum NPC herda memória, nem ao consultar o diário',t=>{
  const {game,m,bento,lia,rosa,event,campaign}=scenario(t)
  const id=m.observe(bento,event,rescue)
  assert.deepEqual(game.journal(campaign),[])
  assert.deepEqual(m.perspective(lia),[])
  assert.deepEqual(m.perspective(rosa),[])
  assert.throws(()=>m.tell(lia,id,rosa,share),/não possui/)
})
test('somente o autor reconhecido desperta rancor, inclusive com dois participantes',t=>{
  const {m,nilo,hero,other,event}=scenario(t)
  m.observe(nilo,event,{...rescue,assunto:'furto',sentimento:'rancor'})
  assert.deepEqual(m.attitude(nilo,{pessoa:hero}),['rancor'])
  assert.deepEqual(m.attitude(nilo,{pessoa:other}),[])
  assert.match(speak(m.perspective(nilo)[0]),/Ari.*explicação/)
})
test('perceber a falta mantém a autoria oculta e sem alvo para retaliação',t=>{
  const {m,nilo,hero,event}=scenario(t)
  assert.throws(()=>m.observe(nilo,event,{...unseen,alvo:'autor',pista:'rosto'}))
  const id=m.observe(nilo,event,unseen)
  assert.throws(()=>m.deduce(nilo,id,hero,70),/pista/)
  const fact=m.perspective(nilo)[0]
  assert.match(speak(fact),/Não sei quem foi/)
  assert.doesNotMatch(JSON.stringify(fact),/Ari|furto|gruta|Operador/)
  assert.deepEqual(m.attitude(nilo,{pessoa:hero}),[])
})
test('uma pista permite uma hipótese errada, mas nunca vira prova ao ser repetida',t=>{
  const {game,m,campaign,other,event,nilo,lia,rosa}=scenario(t)
  const clue=m.observe(nilo,event,disguised)
  const suspicion=m.deduce(nilo,clue,other,99)
  assert.throws(()=>m.deduce(nilo,clue,other,60),/já registrada/)
  const hearsay=m.tell(nilo,suspicion,lia,share)
  m.tell(lia,hearsay,rosa,share)
  const memory=m.perspective(rosa)[0]
  assert.equal(memory.certeza,'suspeita')
  assert.equal(memory.confianca,69)
  assert.match(speak(memory),/Desconfio de Sol/)
  assert.deepEqual(m.attitude(rosa,{pessoa:other}),[])
  assert.equal(game.journal(campaign,'mestre')[0].personagem,'Ari')
})
test('omissões persistem e relatos de baixa confiança não atribuem culpa',t=>{
  const {m,bento,lia,rosa,event}=scenario(t)
  const source=m.observe(bento,event,rescue)
  const heard=m.tell(bento,source,lia,{...share,confianca:30,pista:false})
  m.tell(lia,heard,rosa,share)
  const row=m.perspective(rosa)[0]
  assert.equal(row.confianca,30)
  assert.equal(row.certeza,'suspeita')
  assert.equal(row.pista,'')
})
test('uma pista com o nome escrito não dribla a omissão de identidade',t=>{
  const {m,bento,lia,event}=scenario(t)
  const source=m.observe(bento,event,{...rescue,pista:'broche de ÁRI!'})
  assert.throws(()=>m.tell(bento,source,lia,{...share,identidade:false}),/contém um nome/)
  assert.deepEqual(m.perspective(lia),[])
  m.tell(bento,source,lia,{...share,identidade:false,pista:false})
  assert.doesNotMatch(JSON.stringify(m.perspective(lia)),/ÁRI|Ari/)
})
test('não duplica observações nem aceita repetição ou ciclo de boatos',t=>{
  const {m,bento,lia,event}=scenario(t)
  const source=m.observe(bento,event,rescue)
  const heard=m.tell(bento,source,lia,share)
  assert.throws(()=>m.observe(bento,event,rescue))
  assert.throws(()=>m.tell(bento,source,lia,share))
  assert.throws(()=>m.tell(lia,heard,bento,share))
  assert.equal(m.perspective(bento).length,1)
})
test('atravessar campanhas, atribuir medo sem evidência e ler notas individuais são operações inválidas',t=>{
  const {db,m,game,nilo,event,base}=scenario(t)
  const c=game.create('Outra','Serra','A','1')
  const foreign=new Memories(db,c)
  const stranger=foreign.create('Nilo')
  const id=game.record({...base,chave:'outro',texto:'segredo',acesso:'individual'}).ordem
  assert.throws(()=>m.observe(nilo,id,rescue))
  assert.throws(()=>m.observe(nilo,event,{...disguised,sentimento:'medo'}))
  assert.throws(()=>m.observe(nilo,event,{...rescue,pista:''}))
  assert.throws(()=>m.observe(nilo,event,{...rescue,confianca:101}))
  assert.throws(()=>foreign.observe(stranger,event,rescue))
  const source=m.observe(nilo,event,rescue)
  assert.throws(()=>m.tell(nilo,source,stranger,share))
  assert.equal(m.eventsForAdmin().length,1)
  assert.deepEqual(foreign.perspective(stranger),[])
})
test('grupo reconhecido por um sinal não acusa indivíduos',t=>{
  const {m,event,nilo,hero}=scenario(t)
  m.observe(nilo,event,{...rescue,alvo:'grupo',grupo:'Círculo',assunto:'ameaça',sentimento:'medo'})
  assert.deepEqual(m.attitude(nilo,{grupo:'Círculo'}),['medo'])
  assert.deepEqual(m.attitude(nilo,{pessoa:hero}),[])
  assert.doesNotMatch(JSON.stringify(m.perspective(nilo)),/Ari/)
})
test('o relato guarda o lugar e o dia em que foi ouvido',t=>{
  const {game,m,bento,lia,event,base}=scenario(t)
  const first=m.observe(bento,event,rescue)
  game.record({...base,chave:'cenanova',acesso:'mesa',texto:'Chegada',cena:{data:'Dia 10',lugar:'Vale',descricao:'Chuva'}})
  m.tell(bento,first,lia,share)
  assert.equal(m.perspective(bento)[0].data,'Dia 1')
  assert.equal(m.perspective(lia)[0].data,'Dia 10')
  assert.equal(m.perspective(lia)[0].local,'Vale')
})
test('v2 para v10 preserva cenas e inventário, mantém cópia v2 e reabre uma memória',t=>{
  const root=directory(t)
  const path=join(root,'autodimiourgia.db')
  const old=new DatabaseSync(path)
  old.exec("CREATE TABLE metadados(chave TEXT PRIMARY KEY,valor TEXT); INSERT INTO metadados VALUES ('aplicacao','autodimiourgia');")
  old.exec(schemaV2)
  const game=new Campaigns(old)
  const id=game.create('Vila','Vale','A','1')
  const actor=game.character(id,game.player('Jogador'),'Ari',15)
  const event=game.record({campanha:id,ator:actor,sessao:1,chave:'1',texto:'Recebeu uma pedra',acesso:'mesa',
    cena:{data:'Dia 2',lugar:'Vila',descricao:'Chuva'},mudanca:{item:'Pedra',quantidade:1}}).ordem
  old.close()
  const db=new DatabaseSync(initialize(root).file)
  const memory=new Memories(db,id)
  const npc=memory.create('Nilo')
  memory.observe(npc,event,disguised)
  db.close()
  const back=join(root,'backups')
  const next=new DatabaseSync(initialize(root).file)
  try {
    assert.equal(new Campaigns(next).sheet(id,actor).itens[0].nome,'Pedra')
    assert.equal(new Campaigns(next).scene(id).descricao,'Chuva')
    assert.equal(new Memories(next,id).perspective(npc)[0].pista,'capa azul')
    assert.equal(next.prepare('PRAGMA user_version').get()?.user_version,10)
    assert.equal(readdirSync(back).length,1)
  } finally { next.close() }
  const previous=new DatabaseSync(join(back,readdirSync(back)[0]),{readOnly:true})
  try {
    assert.equal(previous.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.equal(new Campaigns(previous).scene(id).descricao,'Chuva')
  } finally { previous.close() }
})
test('a demonstração é isolada e contrasta a mesma cena nas duas vilas',t=>{
  const path=join(directory(t),'intocada')
  const output=execFileSync(process.execPath,[join(app,'src/cli.ts'),'memoria'],
    {encoding:'utf8',env:{...process.env,AUTODIMIOURGIA_DATA_DIR:path}})
  assert.match(output,/Nilo .*Ari/)
  assert.match(output,/Nilo .*Não sei quem foi/)
  assert.equal(existsSync(path),false)
})
test('menu 13 permite observar, contar e consultar após reiniciar',t=>{
  const root=directory(t)
  const run=(input:string[])=>execFileSync(process.execPath,[join(app,'src/cli.ts'),'mesa'],{
    input:input.join('\n')+'\n',encoding:'utf8',env:{...process.env,AUTODIMIOURGIA_DATA_DIR:root}
  })
  run(['1','Ponte','Vale','ABC','1','3','Jogador','4','1','Ari','10','11','mestre','Resgate na gruta',
    '13','1','Bento','1','Lia','2','1','1','1','2','medalhão','95','2','3','1','1','2','1','2','80','0','0'])
  const output=run(['2','1','13','5','2','0','0'])
  assert.match(output,/Bento me contou sobre um resgate/)
  assert.doesNotMatch(output,/gruta|Ari/)
})
