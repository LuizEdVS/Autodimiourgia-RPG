import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { dirname,join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync,rmSync,readdirSync,existsSync,readFileSync } from 'node:fs'
import { app,initialize } from '../src/storage.ts'
import { schemaV2,schemaV3,upgrade } from '../src/schema.ts'
import { Campaigns } from '../src/campaigns.ts'
import { Memories } from '../src/memories.ts'
import { Generations } from '../src/generations.ts'
import { exportFamily } from '../src/familyPage.ts'

const share={identidade:true,pista:true,confianca:90,sentimento:'gratidão'} as const
const sign={assunto:'resgate',alvo:'autor',pista:'medalhão',confianca:99} as const

function temp(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'rpg-familia-'))
  t.after(()=>{
    if(dirname(root)===tmpdir() && root.startsWith(join(tmpdir(),'rpg-familia-')))
      rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  return root
}
function setup(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('PRAGMA user_version=1')
  upgrade(db,'',false)
  const game=new Campaigns(db)
  const id=game.create('Vila','Vale','Teste','1')
  const g=new Generations(db,id)
  const m=new Memories(db,id)
  const npc=(name:string)=>{
    const n=m.create(name)
    return g.people().find(p=>p.npc===n)!
  }
  const player=game.character(id,game.player('Viajante'),'Ari',10)
  const ari=g.people().find(p=>p.ficha===player)!
  const b=npc('Bento'),l=npc('Lia')
  const base={campanha:id,sessao:Number(game.scene(id).sessao),ator:player,acesso:'mestre' as const}
  const event=game.record({...base,chave:'resgate',texto:'Detalhe reservado da ponte'}).ordem
  const story=m.observe(b.npc!,event,sign)
  return {game,db,id,g,m,npc,ari,b,l,base,event,story}
}

test('duas vilas, 30 anos e uma história que só circulou em uma delas',t=>{
  for(const told of [true,false]) {
    const {g,m,ari,b,l,story,event}=setup(t)
    g.configure(b.id,70,85)
    g.mortality(true)
    g.link(b.id,l.id,'filiação')
    const memory=told?m.tell(b.npc!,story,l.npc!,share):null
    g.planBirth(ari.id,'Noa',2)
    g.planBirth(l.id,'Rosa',4)
    g.advanceTo(10)
    const rosa=g.people().find(p=>p.nome==='Rosa')!
    const noa=g.people().find(p=>p.nome==='Noa')!
    assert.throws(()=>m.observe(rosa.npc!,event,sign),/nascido/)
    if(memory) m.tell(l.npc!,memory,rosa.npc!,share)
    g.advanceTo(30)
    assert.equal(g.person(rosa.id).idade,26)
    assert.equal(g.person(b.id).falecimento,15)
    assert.equal(g.person(b.id).idade,85)
    assert.deepEqual(g.descendants(b.id).map(p=>p.geracao),[1,2])
    assert.equal(g.encounter(rosa.id,noa.id,'medalhão').result,told?'pista':'desconhecido')
    const reply=g.encounter(rosa.id,noa.id,'MEDALHÃO',true)
    assert.equal(reply.result,told?'linhagem':'desconhecido')
    assert.doesNotMatch(reply.speech,/reservado/)
    if(told) {
      assert.equal(m.perspective(rosa.npc!)[0].ano,10)
      assert.match(reply.speech,/Ari/)
    } else assert.doesNotMatch(reply.speech,/Ari|Lia|Bento|resgate/)
    assert.equal(g.encounters().length,2)
    assert.equal(g.encounters()[1].ano,30)
  }
})
test('ano absoluto e avanço em partes produzem o mesmo histórico, sem duplicação',t=>{
  function run(years:number[]) {
    const {g,b,l}=setup(t)
    g.configure(b.id,60,75)
    g.mortality(true)
    g.planBirth(l.id,'Rosa',4)
    g.planBirth(b.id,'Alex',15)
    g.planBirth(b.id,'Bia',20)
    for(const year of years) g.advanceTo(year)
    assert.deepEqual(g.advanceTo(30),[])
    assert.deepEqual(g.births().map(row=>row.estado),['realizado','cancelado','cancelado'])
    return [g.people(),g.links(),g.births()]
  }
  assert.deepEqual(run([10,30]),run([30]))
})
test('envelhece sem morte por padrão e sem falecimento retroativo na ativação',t=>{
  const {g,b,l,ari}=setup(t)
  assert.equal(g.clock().mortality,false)
  g.configure(b.id,75,80)
  g.configure(ari.id,30)
  g.advanceTo(10)
  assert.equal(g.person(b.id).falecimento,null)
  g.mortality(true)
  g.advanceTo(30)
  assert.equal(g.person(b.id).falecimento,11)
  assert.equal(g.person(ari.id).idade,60)
  assert.equal(g.person(l.id).idade,null)
  assert.throws(()=>g.configure(ari.id,60,100),/NPC/)
  assert.throws(()=>g.advanceTo(15),/retroceder/)
  assert.throws(()=>g.advanceTo(50.5))
})
test('mortos têm memória de arquivo e não podem observar, ouvir, contar ou deduzir',t=>{
  const {g,b,l,m,game,story,base}=setup(t)
  const saved=m.tell(b.npc!,story,l.npc!,share)
  const masked=game.record({...base,chave:'mascara',texto:'Outro evento'}).ordem
  const clue=m.observe(b.npc!,masked,{assunto:'furto',alvo:'ninguém',pista:'capa',confianca:65})
  g.configure(b.id,70,71)
  g.mortality(true)
  g.advanceTo(2)
  const after=game.record({...base,chave:'outro',texto:'Outro evento'}).ordem
  assert.equal(m.alive(b.npc!),false)
  assert.equal(m.perspective(b.npc!).length,2)
  assert.throws(()=>m.deduce(b.npc!,clue,base.ator,50),/falecido/)
  assert.equal(m.perspective(l.npc!)[0].narrador,'Bento')
  assert.throws(()=>m.tell(b.npc!,story,l.npc!,share),/falecido/)
  assert.throws(()=>m.observe(b.npc!,after,sign),/falecido/)
  const one=m.observe(l.npc!,after,sign)
  assert.throws(()=>m.tell(l.npc!,one,b.npc!,share),/falecido/)
  assert.throws(()=>g.encounter(b.id,l.id,'medalhão'),/falecida/)
  assert.equal(saved,2)
})
test('adoção, casamento, contato e convivência não transferem conhecimento',t=>{
  const {g,npc,l,m,b,ari}=setup(t)
  const child=npc('Rosa')
  g.link(ari.id,l.id,'casamento')
  g.link(ari.id,child.id,'adoção')
  g.link(b.id,child.id,'contato')
  g.link(l.id,child.id,'convivência')
  assert.deepEqual(g.descendants(ari.id).map(p=>p.nome),['Rosa'])
  assert.deepEqual(g.descendants(l.id),[])
  assert.deepEqual(m.perspective(child.npc!),[])
  assert.throws(()=>g.link(l.id,ari.id,'casamento'))
  assert.throws(()=>g.link(child.id,ari.id,'filiação'))
  assert.throws(()=>g.link(ari.id,ari.id,'adoção'))
  assert.throws(()=>g.link(l.id,ari.id,'filiação'))
})
test('nega ciclos indiretos e datas impossíveis em árvore já criada',t=>{
  const {g,b,l,npc}=setup(t)
  const r=npc('Rosa')
  g.link(b.id,l.id,'filiação')
  g.link(l.id,r.id,'adoção')
  assert.throws(()=>g.link(r.id,b.id,'filiação'))
  g.configure(b.id,60)
  assert.throws(()=>g.configure(l.id,75),/Idade/)
  g.configure(l.id,30)
  assert.throws(()=>g.configure(l.id,25),/definido/)
  assert.throws(()=>g.configure(b.id,60,55),/limite/)
})
test('a mesma pista com um visitante alheio à família não comprova linhagem',t=>{
  const {g,l,b,npc,ari}=setup(t)
  assert.equal(g.encounter(b.id,l.id,'medalhão',true).result,'pista')
  const child=npc('Cris')
  g.link(ari.id,child.id,'adoção')
  assert.equal(g.encounter(b.id,child.id,'outro objeto',true).result,'desconhecido')
  assert.equal(g.encounter(b.id,child.id,'medalhão',true).result,'linhagem')
})
test('identidade omitida nunca reaparece por parentesco ou carta',t=>{
  const {g,m,l,b,ari,story,npc}=setup(t)
  const child=npc('Cris')
  g.link(ari.id,child.id,'filiação')
  m.tell(b.npc!,story,l.npc!,{identidade:false,pista:true,confianca:80})
  const reply=g.encounter(l.id,child.id,'medalhão',true)
  assert.equal(reply.result,'pista')
  assert.doesNotMatch(reply.speech,/Ari/)
})
test('campanhas com nomes iguais não misturam parentes, datas ou encontros',t=>{
  const {db,game,g,b,l}=setup(t)
  const c=game.create('Vila','Vale','Teste','1')
  const other=new Generations(db,c)
  new Memories(db,c).create('Bento')
  const stranger=other.people()[0]
  assert.throws(()=>g.link(l.id,stranger.id,'convivência'))
  assert.throws(()=>g.planBirth(stranger.id,'Rosa',10))
  assert.throws(()=>g.encounter(b.id,stranger.id,'medalhão'))
  g.advanceTo(30)
  assert.equal(other.clock().year,0)
})
test('erro no segundo nascimento desfaz o salto completo',t=>{
  const {g,db,l}=setup(t)
  g.planBirth(l.id,'Uma',2)
  g.planBirth(l.id,'Outra',3)
  assert.throws(()=>g.planBirth(l.id,'Outra',3))
  db.exec(`CREATE TRIGGER simular_falha BEFORE INSERT ON npcs WHEN NEW.nome='Outra'
    BEGIN SELECT RAISE(ABORT,'falha simulada'); END;`)
  assert.throws(()=>g.advanceTo(8),/falha simulada/)
  assert.equal(g.clock().year,0)
  assert.equal(g.people().length,3)
  assert.ok(g.births().every(r=>r.estado==='previsto'))
  db.exec('DROP TRIGGER simular_falha')
  assert.equal(g.advanceTo(8).length,2)
})
test('v3 para v10 mantém pessoas homônimas, eventos e lembranças ao reiniciar',t=>{
  const dir=temp(t),file=join(dir,'autodimiourgia.db')
  const old=new DatabaseSync(file)
  old.exec("CREATE TABLE metadados(chave TEXT PRIMARY KEY,valor TEXT); INSERT INTO metadados VALUES('aplicacao','autodimiourgia');")
  old.exec(schemaV2+schemaV3)
  const game=new Campaigns(old)
  const id=game.create('Vale','Vila','Jogo','1')
  const actor=game.character(id,game.player('Viajante'),'Ari',10)
  game.record({campanha:id,sessao:1,ator:actor,acesso:'mesa',chave:'p',texto:'A ponte'})
  old.exec(`INSERT INTO npcs VALUES(1,1,'Ari');
    INSERT INTO lembrancas VALUES(1,1,1,1,1,'Dia 1','Vila','viu',NULL,'resgate','anel',1,NULL,'reconhecida',99,'gratidão');`)
  old.close()
  const db=new DatabaseSync(initialize(dir).file)
  try {
    const gen=new Generations(db,id)
    assert.equal(gen.people().length,2)
    assert.equal(new Memories(db,id).perspective(1)[0].pista,'anel')
    assert.equal(new Campaigns(db).journal(id)[0].ano,0)
    gen.planBirth(gen.people()[1].id,'Rosa',4)
    gen.advanceTo(30)
  } finally { db.close() }
  const next=new DatabaseSync(initialize(dir).file)
  try {
    const gen=new Generations(next,id)
    assert.equal(gen.clock().year,30)
    assert.equal(gen.people().length,3)
    assert.equal(next.prepare('PRAGMA user_version').get()?.user_version,10)
    assert.equal(readdirSync(join(dir,'backups')).length,1)
    assert.deepEqual(next.prepare('PRAGMA foreign_key_check').all(),[])
  } finally { next.close() }
})
test('demonstração de gerações não acessa o banco particular',t=>{
  const dir=join(temp(t),'fora')
  const result=execFileSync(process.execPath,[join(app,'src/cli.ts'),'geracoes'],{
    encoding:'utf8',env:{...process.env,AUTODIMIOURGIA_DATA_DIR:dir}
  })
  assert.match(result,/família de Ari/)
  assert.match(result,/Não reconheço essa história/)
  assert.equal(existsSync(dir),false)
})
test('árvore privada escapa nomes, omite segredos e não grava no Git',t=>{
  const {g,npc,b,l}=setup(t)
  const child=npc('Rosa & <Sol>')
  g.link(b.id,l.id,'filiação')
  g.link(l.id,child.id,'adoção')
  const dir=temp(t)
  const first=exportFamily(g,b.id,dir)
  assert.equal(dirname(first),dir)
  assert.notEqual(first,exportFamily(g,b.id,dir))
  const page=readFileSync(first,'utf8')
  assert.match(page,/Rosa &amp; &lt;Sol&gt;/)
  assert.match(page,/Adoção/)
  assert.match(page,/2 descendente/)
  assert.doesNotMatch(page,/Ari|medalhão|reservado|<script|<Sol>|https?:/i)
  assert.throws(()=>exportFamily(g,b.id,app),/separadas/)
})
test('a opção 14 registra a família, exige confirmação e retoma o ano correto',t=>{
  const root=temp(t)
  const run=(inputs:string[])=>execFileSync(process.execPath,[join(app,'src/cli.ts'),'mesa'],{
    input:inputs.join('\n')+'\n',encoding:'utf8',env:{...process.env,AUTODIMIOURGIA_DATA_DIR:root}
  })
  const first=run(['1','Vale','Norte','Teste','1','13','1','Lia','0','14','4','1','Rosa','4','6','40','não','6','30','SIM','0','0'])
  assert.match(first,/nasceu Rosa/)
  const resumed=run(['15','2','1','14','7','1','10','1','0','0'])
  assert.match(resumed,/VILA B/)
  assert.equal(readdirSync(root).filter(file=>file.endsWith('.html')).length,1)
  assert.match(resumed,/Ano 30/)
  assert.match(resumed,/Rosa/)
})
