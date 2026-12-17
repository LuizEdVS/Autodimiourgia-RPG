import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync,rmSync,readdirSync } from 'node:fs'
import { initialize } from '../src/storage.ts'
import { Campaigns } from '../src/campaigns.ts'
import { Lighthouse,receipt } from '../src/lighthouse.ts'

function temp(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'farol-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return root
}
function setup(t:TestContext,die=()=>14,limit=0) {
  const file=initialize(temp(t)).file
  const db=new DatabaseSync(file)
  t.after(()=>{if(db.isOpen) db.close()})
  const table=new Lighthouse(db,die)
  const id=table.create('Lua','Vento',limit)
  const [a,b]=table.state(id).heroes
  return {table,db,id,a:a.id,b:b.id,file}
}
test('14 + 3 = 17, dois jogadores e uma única rolagem por pedido mesmo após reiniciar',t=>{
  let calls=0
  const {table,id,a,b,db,file}=setup(t,()=>{calls++;return 14})
  const key=table.request(id,a,'investigar')
  assert.equal(table.request(id,a,'investigar'),key)
  assert.equal(calls,0)
  db.close()
  const reopened=new DatabaseSync(file)
  t.after(()=>reopened.close())
  const play=new Lighthouse(reopened,()=>{calls++;return 14})
  const r=play.roll(id,a,key)
  assert.match(receipt(r.check),/14 \+ 3 = 17/)
  assert.equal(play.roll(id,a,key).repeated,true)
  assert.equal(calls,1)
  assert.equal(play.game.journal(id).length,1)
  play.roll(id,b,play.request(id,b,'agir'))
  assert.equal(play.state(id).turno,2)
  assert.equal(play.state(id).difficulty,11)
  assert.equal(play.game.journal(id).length,2)
})
test('pausa protege o pedido e o diário, e ninguém rola pelo outro personagem',t=>{
  const {table,id,a,b}=setup(t)
  const key=table.request(id,a,'convencer','Peço uma canoa.')
  const other=table.create('Lua','Vento')
  assert.throws(()=>table.roll(id,b,key))
  assert.throws(()=>table.roll(other,a,key))
  assert.throws(()=>table.request(id,b,'agir'))
  assert.throws(()=>table.request(id,a,'agir'))
  assert.throws(()=>table.game.advance(id,table.state(id).sessao))
  table.pause(id,true)
  assert.throws(()=>table.roll(id,a,key))
  assert.throws(()=>table.request(id,a,'agir'))
  assert.equal(table.game.journal(id).length,0)
  table.pause(id,false)
  assert.equal(table.roll(id,a,key).check.acao,'Peço uma canoa.')
  assert.equal(table.state(other).turno,0)
})
test('combate alterna a iniciativa, aplica dano uma vez e permite três desfechos',t=>{
  for(const [dice,hp,ending] of [
    [[1,1,1,1,1,1],2,/vozes dos barcos/],
    [[1,1,1,1,20,1],2,/outras velas/],
    [[20,20,20,20,20,20],3,/Todos os barcos/]
  ] as const) {
    let index=0
    const {table,id,a,b}=setup(t,()=>dice[index++])
    for(const actor of [a,b,a,b,a,b]) {
      const key=table.request(id,actor,'agir')
      table.roll(id,actor,key)
      table.roll(id,actor,key)
    }
    const state=table.state(id)
    assert.equal(index,6)
    assert.deepEqual(state.heroes.map(h=>h.vida),[hp,hp])
    assert.match(state.history[5].efeito!,ending)
    assert.equal(table.game.journal(id).length,6)
    assert.throws(()=>table.request(id,a,'agir'))
    table.game.advance(id,state.sessao)
  }
})
test('erro na gravação desfaz o evento, preserva o pedido e não avança turno',t=>{
  const {table,id,a,db}=setup(t)
  const key=table.request(id,a,'agir')
  db.exec("CREATE TRIGGER falhar BEFORE UPDATE ON testes_farol BEGIN SELECT RAISE(ABORT,'falhou'); END;")
  assert.throws(()=>table.roll(id,a,key),/falhou/)
  assert.equal(table.game.journal(id).length,0)
  assert.equal(table.state(id).turno,0)
  assert.equal(table.state(id).pending.pedido,key)
})
test('v4 para v5 preserva campanha e ficha e guarda uma cópia anterior íntegra',t=>{
  const dir=temp(t)
  const file=initialize(dir).file
  const db=new DatabaseSync(file)
  db.exec('DROP TABLE testes_farol; DROP TABLE equipe; DROP TABLE farol; PRAGMA user_version=4')
  const game=new Campaigns(db)
  const c=game.create('Vale','Mundo','Outro sistema','1')
  const hero=game.character(c,game.player('Brisa'),'Foz',19)
  db.close()
  initialize(dir)
  initialize(dir)
  const files=readdirSync(join(dir,'backups'))
  assert.equal(files.length,1)
  for(const [path,v] of [[file,5],[join(dir,'backups',files[0]),4]] as const){
    const copy=new DatabaseSync(path,{readOnly:true})
    try {
      assert.equal(copy.prepare('PRAGMA user_version').get()?.user_version,v)
      assert.equal(copy.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok')
      assert.equal(new Campaigns(copy).sheet(c,hero).vida,19)
    } finally { copy.close() }
  }
})

import { execFileSync } from 'node:child_process'
import { app } from '../src/storage.ts'

function menu(root:string,...lines:string[]) {
  return execFileSync(process.execPath,['src/cli.ts','mesa'],{cwd:app,encoding:'utf8',
    input:lines.join('\n')+'\n',env:{...process.env,OPENAI_API_KEY:'',AUTODIMIOURGIA_DATA_DIR:root}})
}
test('opções 16 e 17 completam a partida no terminal, sem registrar conversa ou repetição',t=>{
  const dir=temp(t)
  const first=menu(dir,'16','Mar','Sol','1 Examino a água','pausa','rolar','conversa externa','sair','0')
  assert.match(first,/Em pausa/)
  const second=menu(dir,'17','1','voltar','rolar','rolar','2','rolar',...Array(4).fill(['3','rolar']).flat(),'0')
  assert.match(second,/Fim da aventura/)
  assert.match(second,/Cena 3\/3/)
  const db=new DatabaseSync(initialize(dir).file)
  try {
    const journal=new Campaigns(db).journal(1)
    assert.equal(journal.length,6)
    assert.match(String(journal[0].texto),/Examino a água/)
    assert.doesNotMatch(JSON.stringify(journal),/conversa externa/)
  } finally {db.close()}
})
