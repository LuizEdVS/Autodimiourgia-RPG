import { legacyTable } from './legacyTable.ts'
import test,{ type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync,rmSync,readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { app,initialize } from '../src/storage.ts'
import { Sessions } from '../src/sessions.ts'
import { Lighthouse } from '../src/lighthouse.ts'
import { rehearse } from '../src/migration.ts'

function fixture(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'mesa-'))
  const file=initialize(dir).file
  const db=new DatabaseSync(file)
  t.after(()=>{if(db.isOpen) db.close(); rmSync(dir,{recursive:true,force:true})})
  const panel=new Sessions(db)
  const game=panel.game
  const campaign=game.create('Vale','Costa','Livre','1')
  const actor=game.character(campaign,game.player('Brisa'),'Lua',10)
  const session=Number(game.scene(campaign).sessao)
  return {dir,file,db,panel,game,campaign,actor,session}
}

test('histórico público por sessão, pendências entre temporadas e isolamento de campanha',t=>{
  const {panel,game,campaign,actor,session}=fixture(t)
  const other=game.create('Vale','Costa','Outro','1')
  for(const acesso of ['mestre','mesa','individual'] as const)
    game.record({campanha:campaign,sessao:session,ator:actor,chave:acesso,acesso,texto:'nota '+acesso})
  const task=panel.add(campaign,'Rever mapa oculto')
  assert.equal(panel.list(campaign)[0].ações,1)
  game.advance(campaign,session,true)
  const previous=panel.summary(campaign,session)
  assert.match(previous,/nota mesa/)
  assert.doesNotMatch(previous,/oculto|nota mestre|nota individual/)
  assert.doesNotMatch(panel.summary(campaign),/nota mesa/)
  assert.throws(()=>panel.summary(other,session))
  assert.throws(()=>panel.resolve(other,task))
  assert.equal(panel.pending(other).length,0)
  assert.equal(panel.pending(campaign)[0].temporada,1)
  panel.resolve(campaign,task)
  assert.equal(panel.pending(campaign).length,0)
})

test('opção 19 protege o painel privado quando a mesa é reaberta',t=>{
  const {dir,campaign}=fixture(t)
  const menu=(...answers:string[])=>execFileSync(process.execPath,['src/cli.ts','mesa'],{cwd:app,
    env:{...process.env,AUTODIMIOURGIA_DATA_DIR:dir},encoding:'utf8',
    input:['2',campaign,'19',...answers,'0'].join('\n')+'\n'})
  menu('2','PRIVADO','1','Rastro secreto','0')
  assert.doesNotMatch(menu('2','cancelar'),/Rastro secreto/)
  assert.match(menu('2','PRIVADO','0'),/Rastro secreto/)
})

test('v5 para v10 ensaia uma cópia e retoma em pausa sem jogar de novo',t=>{
  const {db,dir}=fixture(t)
  const game=new Lighthouse(db,()=>14)
  const id=game.create('Mar','Sol')
  const [a,b]=game.state(id).heroes
  const first=game.request(id,a.id,'investigar')
  game.roll(id,a.id,first)
  const second=game.request(id,b.id,'agir','Texto ainda não confirmado')
  game.pause(id,true)
  legacyTable(db)
  db.exec('DROP TABLE reservas; DROP TABLE limites_agentes; DROP TABLE orcamentos; DROP TABLE interacoes_discord; DROP TABLE mesas_discord; DROP TABLE pendencias; PRAGMA user_version=5')
  db.close()
  const next=new DatabaseSync(initialize(dir).file)
  try {
    const panel=new Sessions(next)
    const resume=panel.summary(id)
    assert.match(resume,/14 \+ 3 = 17/)
    assert.match(resume,/Vez de Sol/)
    assert.match(resume,/Em pausa/)
    assert.doesNotMatch(resume,/Texto ainda/)
    const play=new Lighthouse(next,()=>{throw Error('Nova rolagem indevida')})
    assert.equal(play.state(id).pending.pedido,second)
    play.pause(id,false)
    assert.equal(play.roll(id,a.id,first).repeated,true)
    assert.equal(play.game.journal(id).length,1)
  } finally {next.close()}
  const backups=readdirSync(join(dir,'backups'))
  assert.equal(backups.length,1)
  const original=new DatabaseSync(join(dir,'backups',backups[0]),{readOnly:true})
  try {assert.equal(original.prepare('PRAGMA user_version').get()?.user_version,5)}
  finally {original.close()}
})

test('ensaio rejeita perda de conteúdo mesmo sem mudança na contagem de fichas',t=>{
  const {db,dir,actor,campaign,game}=fixture(t)
  assert.throws(()=>rehearse(db,dir,7,copy=>copy.exec('UPDATE fichas SET vida=0')),/divergentes/)
  assert.equal(game.sheet(campaign,actor).vida,10)
})
