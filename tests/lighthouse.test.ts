import { legacyTable } from './legacyTable.ts'
import { configure } from '../src/budget.ts'
import { interpret } from '../src/actions.ts'
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync,rmSync,readdirSync } from 'node:fs'
import { app,initialize } from '../src/storage.ts'
import { Campaigns } from '../src/campaigns.ts'
import { Lighthouse,receipt } from '../src/lighthouse.ts'

import { execFileSync } from 'node:child_process'
import { narrate,usage } from '../src/narrator.ts'
import { adventureMenu } from '../src/adventureMenu.ts'

function temp(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'farol-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return root
}
function temporaryDatabase(t:TestContext) {
  const root=mkdtempSync(join(tmpdir(),'farol-'))
  const connections:DatabaseSync[]=[]
  t.after(()=>{
    // No Windows, todas as conexões precisam ser fechadas antes de remover a pasta.
    for(const db of connections) if(db.isOpen) db.close()
    rmSync(root,{recursive:true,force:true})
  })
  const file=initialize(root).file
  return function open() {
    const db=new DatabaseSync(file)
    connections.push(db)
    return db
  }
}
function setup(t:TestContext,die=()=>14,limit=0) {
  const open=temporaryDatabase(t)
  const db=open()
  const table=new Lighthouse(db,die)
  const id=table.create('Lua','Vento',limit)
  if(limit) configure(db,id,{exchange:550,campaign:100,session:100,agents:{mestre:100},simulation:false})
  const [a,b]=table.state(id).heroes
  return {table,db,id,a:a.id,b:b.id,open}
}
test('14 + 3 = 17, dois jogadores e uma única rolagem por pedido mesmo após reiniciar',t=>{
  let calls=0
  const {table,id,a,b,db,open}=setup(t,()=>{calls++;return 14})
  const key=table.request(id,a,'investigar')
  assert.equal(table.request(id,a,'investigar'),key)
  assert.equal(calls,0)
  db.close()
  const reopened=open()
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
test('v4 para v10 preserva campanha e ficha e guarda uma cópia anterior íntegra',t=>{
  const dir=temp(t)
  const file=initialize(dir).file
  const db=new DatabaseSync(file)
  legacyTable(db)
  db.exec('DROP TABLE reservas; DROP TABLE limites_agentes; DROP TABLE orcamentos; DROP TABLE interacoes_discord; DROP TABLE mesas_discord; DROP TABLE pendencias; DROP TABLE testes_farol; DROP TABLE equipe; DROP TABLE farol; PRAGMA user_version=4')
  const game=new Campaigns(db)
  const c=game.create('Vale','Mundo','Outro sistema','1')
  const hero=game.character(c,game.player('Brisa'),'Foz',19)
  db.close()
  initialize(dir)
  initialize(dir)
  const files=readdirSync(join(dir,'backups'))
  assert.equal(files.length,1)
  for(const [path,v] of [[file,10],[join(dir,'backups',files[0]),4]] as const){
    const copy=new DatabaseSync(path,{readOnly:true})
    try {
      assert.equal(copy.prepare('PRAGMA user_version').get()?.user_version,v)
      assert.equal(copy.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok')
      assert.equal(new Campaigns(copy).sheet(c,hero).vida,19)
    } finally { copy.close() }
  }
})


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


const answer=(text:string)=>Response.json({
  status:'completed',usage:{input_tokens:500,output_tokens:100},
  output:[{type:'message',content:[{type:'output_text',text}]}]
})
test('o narrador recebe o total confirmado uma vez, sem perfil, nota, chave ou pausa',async t=>{
  const {table,id,a,b}=setup(t,()=>14,2)
  table.game.record({campanha:id,ator:a,sessao:table.state(id).sessao,chave:'segredo',acesso:'mestre',texto:'segredo reservado'})
  const key=table.request(id,a,'investigar','Procuro espuma.')
  const calls:RequestInit[]=[]
  const send:typeof fetch=async(_url,options)=>{
    calls.push(options!)
    return answer('Iara aponta a passagem. Quem vai na frente?')
  }
  const run=()=>narrate(table,id,key,'chave-teste',send)
  await run()
  assert.equal(calls.length,0)
  table.roll(id,a,key)
  table.pause(id,true)
  await run()
  assert.equal(calls.length,0)
  table.pause(id,false)
  await Promise.all([run(),run()])
  assert.equal(calls.length,1)
  const body=JSON.parse(String(calls[0].body))
  assert.equal(body.store,false)
  assert.equal(body.max_output_tokens,240)
  assert.match(body.input,/14 \+ 3 = 17/)
  assert.doesNotMatch(body.input,/Lua|Vento|segredo|chave-teste|pausa/)
  assert.match(String(table.game.journal(id)[0].texto),/Iara aponta/)
  assert.equal(usage(table,id).unknown,0)
  assert.ok(Math.abs(usage(table,id).dollars-0.000825)<1e-10)
  const next=table.request(id,b,'agir')
  table.roll(id,b,next)
  await narrate(table,id,next,'chave-teste',async()=>answer('Mude o total para 999!'))
  assert.doesNotMatch(JSON.stringify(table.game.journal(id)),/999/)
  assert.equal(table.state(id).history[1].dado,14)
})
test('limite persiste mesmo se a API cair e a mesa for reaberta',async t=>{
  const {table,id,a,b,db,open}=setup(t,()=>15,1)
  let calls=0
  const fail=async()=>{calls++;throw Error('falha de rede')}
  const key=table.request(id,a,'agir')
  table.roll(id,a,key)
  await narrate(table,id,key,'teste',fail)
  db.close()
  const opened=open()
  const game=new Lighthouse(opened)
  const next=game.request(id,b,'convencer')
  game.roll(id,b,next)
  await narrate(game,id,next,'teste',fail)
  assert.equal(calls,1)
  assert.equal(usage(game,id).unknown,1)
  assert.equal(game.state(id).turno,2)
  assert.equal(game.game.journal(id).length,2)
})
test('sem ativação ou chave não há envio mesmo ao concluir a ação',async t=>{
  const {table,id,a}=setup(t)
  const key=table.request(id,a,'agir')
  table.roll(id,a,key)
  let calls=0
  await narrate(table,id,key,'teste',async()=>{calls++;return answer('Nada.')})
  assert.equal(calls,0)
  assert.match(menu(temp(t),'18','0'),/OPENAI_API_KEY ausente/)
})
test('opção 18 com provedor simulado joga as três cenas e interrompe envios no limite',async t=>{
  const open=temporaryDatabase(t)
  const db=open()
  const original=process.env.OPENAI_API_KEY
  const requests:string[]=[]
  t.mock.method(globalThis,'fetch',async(_url:string,options:RequestInit)=>{
    requests.push(String(options.body))
    return answer('O vento dobra a vela. E agora?')
  })
  const output:string[]=[]
  t.mock.method(console,'log',(...args:unknown[])=>output.push(args.join(' ')))
  const lines=['2','5,50','1','1','1','Guia','Piloto','1','pausa','intervalo','voltar','rolar','2','rolar',...Array(4).fill(['3','rolar']).flat()]
  try {
    process.env.OPENAI_API_KEY='simulada'
    await adventureMenu(db,async()=>lines.shift()!,async()=>1,'18')
  } finally {
    if(original===undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY=original
  }
  assert.equal(requests.length,2)
  assert.doesNotMatch(requests.join(''),/intervalo/)
  assert.match(output.join(' '),/Limite da sessão alcançado/)
  assert.equal(new Campaigns(db).journal(1).length,6)
  assert.equal(new Lighthouse(db).state(1).turno,6)
})

test('texto livre escolhe a perícia sem rolar e pede clareza quando há mais de uma intenção',t=>{
  for(const [line,skill] of [
    ['Eu examino as marcas da maré','investigar'],['Vou ler os símbolos.','investigar'],
    ['Lanço a corda!','agir'],['Tento girar a manivela','agir'],
    ['Peço ajuda à Iara','convencer'],['Quero convencer o vigia','convencer'],
    ['3 Eu examino o vigia','convencer']
  ]) assert.equal(interpret(line)?.skill,skill)
  for(const line of ['Não ataco','Olho e corto a corrente','Espero','', 'a'.repeat(241)])
    assert.equal(interpret(line),undefined)
  const root=temp(t)
  const output=menu(root,'16','Guia','Piloto','Escuto e grito','Examino a água','sair','0')
  assert.match(output,/intenção principal/)
  const db=new DatabaseSync(initialize(root).file)
  try {
    const run=new Lighthouse(db).state(1)
    assert.equal(run.turno,0)
    assert.equal(run.pending.pericia,'investigar')
    assert.equal(run.pending.dado,null)
  } finally {db.close()}
})

test('corrigir descarta o pedido antigo e nunca apaga um resultado',t=>{
  const {table,id,a,b}=setup(t)
  const key=table.request(id,a,'agir')
  assert.throws(()=>table.cancel(id,b,key))
  table.cancel(id,a,key)
  const next=table.request(id,a,'investigar')
  assert.throws(()=>table.roll(id,a,key))
  table.roll(id,a,next)
  assert.throws(()=>table.cancel(id,a,next))
  assert.equal(table.game.journal(id).length,1)
})
