import { legacyTable } from './legacyTable.ts'
import { createHash } from 'node:crypto'
import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { appendFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename,join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { app,initialize } from '../src/storage.ts'
import { backups,restore,snapshot } from '../src/backups.ts'
import { Sessions } from '../src/sessions.ts'
import { Lighthouse } from '../src/lighthouse.ts'
import { Memories } from '../src/memories.ts'
import { Generations } from '../src/generations.ts'

function setup(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'copia-'))
  const data=join(root,'Dados originais')
  const file=initialize(data).file
  const db=new DatabaseSync(file)
  t.after(()=>{if(db.isOpen) db.close();rmSync(root,{recursive:true,force:true})})
  const destination=join(root,'Restauração da mesa')
  const run=(...lines:string[])=>execFileSync(process.execPath,['src/cli.ts','mesa'],{
    cwd:app,encoding:'utf8',env:{...process.env,AUTODIMIOURGIA_DATA_DIR:data},input:lines.join('\n')+'\n'})
  return {db,root,data,file,destination,run}
}

test('a instalação recuperada retoma um teste do Farol sem abrir o banco original',t=>{
  const {data,db,file,run,destination}=setup(t)
  db.close()
  run('16','Lua','Sol','1','rolar','2','pausa','sair','0')
  const list=backups(file)
  assert.equal(list.length,1)
  const source=join(data,'backups',list[0].pasta)
  const before=readFileSync(file)
  const original=new DatabaseSync(file,{readOnly:true})
  const old=new Lighthouse(original).state(1)
  original.close()
  renameSync(file,file+'.fora')
  mkdirSync(destination)
  execFileSync(process.execPath,['src/cli.ts','restaurar',source,destination],{
    cwd:app,env:{...process.env,AUTODIMIOURGIA_DATA_DIR:data}})
  assert.equal(existsSync(file),false)
  const env={...process.env,AUTODIMIOURGIA_DATA_DIR:data}
  const program=join(destination,'Autodimiourgia RPG')
  const result=execFileSync(process.execPath,['src/cli.ts','mesa'],{cwd:program,env,encoding:'utf8',
    input:'17\n1\nvoltar\nrolar\nrolar\nsair\n0\n'})
  assert.match(result,/Cena 2\/3/)
  const recovered=new DatabaseSync(join(destination,'RPG IA','autodimiourgia.db'),{readOnly:true})
  try {
    const state=new Lighthouse(recovered).state(1)
    assert.equal(state.turno,2)
    assert.equal(state.history[0].dado,old.history[0].dado)
    assert.equal(state.history[1].pedido,old.pending.pedido)
  } finally {recovered.close()}
  assert.equal(existsSync(file),false)
  assert.deepEqual(readFileSync(file+'.fora'),before)
  assert.equal(existsSync(join(program,'.env')),false)
})

test('M10 · a cópia retém parentesco, relatos, inventário e segredos sem revelar notas na mesa',t=>{
  const {db,file,destination}=setup(t)
  const panel=new Sessions(db)
  const game=panel.game
  const id=game.create('Barra','Vale','Livre','1')
  const actor=game.character(id,game.player('Viajante'),'Ari',15)
  const m=new Memories(db,id),g=new Generations(db,id)
  const elder=m.create('Bento'),mother=m.create('Lia')
  const a=g.people().find(p=>p.ficha===actor)!
  const b=g.people().find(p=>p.npc===elder)!
  const l=g.people().find(p=>p.npc===mother)!
  g.link(b.id,l.id,'filiação')
  const action={campanha:id,sessao:Number(game.scene(id).sessao),ator:actor}
  game.record({...action,chave:'item',texto:'Corda',acesso:'mesa',mudanca:{item:'Corda',quantidade:2}})
  const secret=game.record({...action,chave:'ponte',texto:'Entrada secreta no poço',acesso:'mestre'}).ordem
  game.record({...action,chave:'pessoal',texto:'Carta particular',acesso:'individual'})
  panel.add(id,'Destino reservado')
  const memory=m.observe(elder,secret,{assunto:'resgate',alvo:'autor',pista:'medalhão',confianca:100,sentimento:'gratidão'})
  const share={identidade:true,pista:true,confianca:90,sentimento:'gratidão'} as const
  const story=m.tell(elder,memory,mother,share)
  g.planBirth(a.id,'Noa',2)
  g.planBirth(l.id,'Rosa',4)
  g.advanceTo(10)
  const rosa=g.people().find(p=>p.nome==='Rosa')!
  const noa=g.people().find(p=>p.nome==='Noa')!
  m.tell(mother,story,rosa.npc!,share)
  g.advanceTo(30)
  const source=snapshot(db,file)
  const encounter=g.encounter(rosa.id,noa.id,'medalhão',true)
  assert.equal(encounter.result,'linhagem')
  const restored=new DatabaseSync(restore(source,destination).file)
  try {
    const after=new Sessions(restored)
    const family=new Generations(restored,id)
    const result=family.encounter(rosa.id,noa.id,'medalhão',true)
    assert.deepEqual(result,encounter)
    assert.deepEqual(family.links(),g.links())
    assert.deepEqual(new Memories(restored,id).perspective(rosa.npc!),m.perspective(rosa.npc!))
    assert.deepEqual(after.game.sheet(id,actor),game.sheet(id,actor))
    assert.deepEqual(after.pending(id),panel.pending(id))
    for(const visibility of ['mestre','individual','mesa'] as const)
      assert.deepEqual(after.game.journal(id,visibility,actor),game.journal(id,visibility,actor))
    assert.doesNotMatch(result.speech+after.summary(id)+JSON.stringify(after.game.journal(id)),/secreta|particular|reservado/)
  } finally {restored.close()}
})

test('destino ocupado, dentro do Git ou da origem e cópia alterada são recusados',t=>{
  const {db,file,destination,root,data}=setup(t)
  const source=snapshot(db,file)
  const old=readFileSync(file)
  const occupied=join(root,'ocupado')
  mkdirSync(occupied)
  writeFileSync(join(occupied,'guardar.txt'),'não alterar')
  assert.throws(()=>restore(source,occupied),/vazia/)
  assert.equal(readFileSync(join(occupied,'guardar.txt'),'utf8'),'não alterar')
  mkdirSync(join(occupied,'.git'))
  assert.throws(()=>restore(source,join(occupied,'teste')),/Git/)
  assert.throws(()=>restore(source,join(data,'outra')),/origem/)
  assert.throws(()=>restore(source,app),/separadas/)
  appendFileSync(join(source,basename(file)),'alterado')
  assert.throws(()=>restore(source,destination),/alterada/)
  assert.equal(existsSync(destination),false)
  assert.deepEqual(readFileSync(file),old)
})

test('menu 20 e 21 cria e restaura sem substituir dados nem duplicar cópias sem uso',t=>{
  const {data,file,db,run,destination}=setup(t)
  db.close()
  run('1','Teste','Costa','Livre','1','20','21','1',destination,'0')
  assert.equal(backups(file).length,1)
  assert.equal(existsSync(join(destination,'RPG IA',basename(file))),true)
  run('2','1','19','0','0')
  assert.equal(backups(file).length,1)
  run('2','1','7','S','0')
  assert.equal(backups(file).length,3)
  const sessions=backups(file).map(row=>{
    const conn=new DatabaseSync(join(data,'backups',row.pasta,basename(file)),{readOnly:true})
    try {return new Sessions(conn).game.scene(1).numero} finally {conn.close()}
  })
  assert.deepEqual(sessions.sort(),[1,1,2])
})

test('fechamento normal com alterações cria cópia e ignora pastas incompletas',t=>{
  const {data,file,db,run}=setup(t)
  db.close()
  run('1','Vila','Campo','Livre','1','0')
  mkdirSync(join(data,'backups','.criando-teste'))
  assert.equal(readdirSync(join(data,'backups')).length,2)
  assert.equal(backups(file).length,1)
})

test('falha ao criar uma cópia não apaga o histórico nem publica um pacote incompleto',t=>{
  const {db,file,data}=setup(t)
  const game=new Sessions(db).game
  game.create('Vila','Campo','Livre','1')
  db.exec('DROP TABLE pendencias')
  assert.throws(()=>snapshot(db,file),/incompleta/)
  assert.equal(game.list().length,1)
  assert.deepEqual(readdirSync(join(data,'backups')),[])
})

for(const version of [6,8,9]) test('a versão 10 restaura e migra um pacote da versão '+version+' preservando o original',t=>{
  const {file,db,destination,data}=setup(t)
  const sessions=new Sessions(db)
  const id=sessions.game.create('Antiga','Vila','Livre','1')
  sessions.add(id,'Resolver a ponte')
  if(version===9) db.exec('DROP TABLE participacoes; PRAGMA user_version=9')
  else legacyTable(db)
  if(version===6) db.exec('DROP TABLE reservas; DROP TABLE limites_agentes; DROP TABLE orcamentos; DROP TABLE interacoes_discord; DROP TABLE mesas_discord; PRAGMA user_version=6')
  const folder=join(data,'backups','mesa-anterior')
  mkdirSync(folder)
  const copy=join(folder,basename(file))
  db.prepare('VACUUM INTO ?').run(copy)
  const bytes=readFileSync(copy)
  writeFileSync(join(folder,'manifesto.json'),JSON.stringify({
    programa:'autodimiourgia',versao:version===6?'0.6.0':version===8?'0.7.0-beta.4':'0.7.0-beta.6',banco:version,sha256:createHash('sha256').update(bytes).digest('hex')
  }))
  const after=new DatabaseSync(restore(folder,destination).file)
  try {
    assert.equal(after.prepare('PRAGMA user_version').get()?.user_version,10)
    assert.equal(new Sessions(after).pending(id)[0].texto,'Resolver a ponte')
    assert.deepEqual(readFileSync(copy),bytes)
  } finally {after.close()}
})
