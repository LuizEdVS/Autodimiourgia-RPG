import { legacyTable } from './legacyTable.ts'
import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { initialize } from '../src/storage.ts'
import { Lighthouse } from '../src/lighthouse.ts'
import { snapshot,restore } from '../src/backups.ts'
import { narrate,usage } from '../src/narrator.ts'
import { adventureMenu } from '../src/adventureMenu.ts'
import { configure,budget,reserveCost,attemptCost,cents,reais,type Limits } from '../src/budget.ts'

const limits:Limits={exchange:550,session:1000,campaign:1400,agents:{mestre:1200,npc:200},simulation:false}
function setup(t:TestContext,settings:Limits|null=limits) {
  const dir=mkdtempSync(join(tmpdir(),'orcamento-'))
  const data=join(dir,'dados')
  const file=initialize(data).file
  const connections:DatabaseSync[]=[]
  function open(path=file) {
    const db=new DatabaseSync(path)
    connections.push(db)
    return db
  }
  t.after(()=>{
    for(const db of connections) if(db.isOpen) db.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const db=open()
  const table=new Lighthouse(db,()=>14)
  const id=table.create('Guia','Piloto',6)
  if(settings) configure(db,id,settings)
  const session=table.state(id).sessao
  function roll(game=table) {
    const actor=game.state(id).hero.id
    const key=game.request(id,actor,'investigar')
    game.roll(id,actor,key)
    return key
  }
  return {dir,data,file,db,open,table,id,session,roll}
}

test('moeda em centavos, arredondamento para cima e rejeição de formatos ambíguos',()=>{
  for(const value of ['5.5','5,50',' 5,5 ']) assert.equal(cents(value),550)
  assert.equal(reais(cents('0,01')),'R$ 0,01')
  assert.equal(attemptCost(550),6)
  assert.equal(attemptCost(500),5)
  for(const text of ['-1','1.000','1e2','NaN','','1,','1,1.2','1000000']) assert.throws(()=>cents(text))
  for(const value of [0,1.1,Infinity,NaN,-1]) assert.throws(()=>attemptCost(value))
})

test('R$ 9 de R$ 10 na sessão bloqueiam R$ 2, aceitam R$ 1 e preservam o saldo da outra campanha',t=>{
  const {db,id,session,table}=setup(t)
  const other=table.create('Mar','Sol',6)
  configure(db,other,limits)
  assert.ok(reserveCost(db,id,session,'mestre','a',900))
  assert.equal(budget(db,id,session)!.scopes[0].low,true)
  assert.equal(reserveCost(db,id,session,'mestre','b',200),false)
  assert.ok(reserveCost(db,id,session,'mestre','b',100))
  assert.equal(reserveCost(db,id,session,'npc','c',1),false)
  const next=table.state(other).sessao
  assert.equal(reserveCost(db,id,next,'mestre','x',50),false)
  assert.equal(reserveCost(db,other,next,'desconhecido','a',50),false)
  assert.ok(reserveCost(db,other,next,'mestre','a',50))
  assert.equal(budget(db,other,next)!.scopes[1].used,50)
})

test('o teto do agente vale na campanha, o de sessão recomeça e o da campanha soma sem duplicar',t=>{
  const {db,table}=setup(t)
  const game=table.game
  const c=game.create('Porto','Ilhas','Teste','1')
  configure(db,c,{...limits,campaign:1300})
  const first=Number(game.scene(c).sessao)
  assert.ok(reserveCost(db,c,first,'mestre','um',1000))
  const second=game.advance(c,first)
  assert.equal(reserveCost(db,c,second,'npc','um',50),false)
  assert.equal(reserveCost(db,c,second,'mestre','dois',201),false)
  assert.ok(reserveCost(db,c,second,'mestre','dois',200))
  assert.equal(reserveCost(db,c,second,'npc','tres',101),false)
  assert.ok(reserveCost(db,c,second,'npc','tres',100))
  assert.deepEqual(budget(db,c,second,'npc')!.scopes.map(s=>s.used),[300,1300,100])
})

test('configuração inválida reverte e uma campanha sem orçamento não envia requisições',async t=>{
  const {db,table,id,roll,session}=setup(t,null)
  assert.throws(()=>configure(db,id,{...limits,agents:{mestre:10,npc:-1}}))
  assert.equal(budget(db,id,session),undefined)
  let calls=0
  await narrate(table,id,roll(),'teste',async()=>{calls++;throw Error()})
  assert.equal(calls,0)
  assert.equal(usage(table,id).attempts,0)
})

for(const [name,overrides] of [
  ['sessão',{session:5}],['campanha',{campaign:0}],['agente',{agents:{mestre:1}}]
] as const) test('bloqueia antes do envio por limite de '+name+' e preserva a rolagem',async t=>{
  const {table,id,roll}=setup(t,{...limits,...overrides})
  let calls=0
  await narrate(table,id,roll(),'teste',async()=>{calls++;throw Error()})
  assert.equal(calls,0)
  assert.equal(usage(table,id).attempts,0)
  assert.equal(table.state(id).history[0].dado,14)
  assert.equal(table.game.journal(id).length,1)
})

test('dois acessos simultâneos e falha de rede mantêm uma única reserva após reiniciar',async t=>{
  const {db,open,table,id,session,roll}=setup(t,{...limits,session:6})
  const key=roll()
  const another=new Lighthouse(open())
  let calls=0
  const fail=async()=>{calls++;throw Error('sem resposta')}
  await Promise.all([table,another].map(g=>narrate(g,id,key,'teste',fail)))
  assert.equal(usage(table,id).unknown,1)
  db.close()
  another.db.close()
  const resumed=new Lighthouse(open())
  await narrate(resumed,id,roll(resumed),'teste',fail)
  assert.equal(calls,1)
  assert.equal(usage(resumed,id).attempts,1)
  assert.equal(budget(resumed.db,id,session)!.available,0)
  assert.equal(resumed.state(id).turno,2)
})

test('a falha ao registrar tentativa desfaz o débito e mantém o resultado oficial',async t=>{
  const {db,table,id,roll,session}=setup(t)
  const key=roll()
  db.exec("CREATE TRIGGER falha BEFORE UPDATE OF chamadas ON farol BEGIN SELECT RAISE(ABORT,'indisponível'); END")
  let calls=0
  await assert.rejects(narrate(table,id,key,'teste',async()=>{calls++;throw Error()}),/indisponível/)
  assert.equal(calls,0)
  assert.equal(budget(db,id,session)!.scopes[0].used,0)
  assert.equal(usage(table,id).attempts,0)
  assert.equal(table.state(id).turno,1)
})

test('a migração da v7 inclui tentativas antigas e preserva a reserva na restauração',async t=>{
  const {db,dir,open,table,id,roll,session,data,file}=setup(t)
  await narrate(table,id,roll(),'teste',async()=>{throw Error()})
  legacyTable(db)
  db.exec('DROP TABLE reservas; DROP TABLE limites_agentes; DROP TABLE orcamentos; PRAGMA user_version=7')
  db.close()
  initialize(data)
  const migrated=open()
  configure(migrated,id,{...limits,session:6})
  assert.equal(budget(migrated,id,session)!.available,0)
  assert.throws(()=>configure(migrated,id,limits))
  const fresh=open(restore(snapshot(migrated,file),join(dir,'copia')).file)
  assert.equal(budget(fresh,id,session)!.available,0)
  assert.equal(new Lighthouse(fresh).state(id).chamadas,1)
})

test('opções 23 e 17 simulam sem rede mesmo com chave, avisam e terminam no modo local',async t=>{
  const {db,open}=setup(t)
  const before=process.env.OPENAI_API_KEY
  let calls=0
  t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('rede proibida')})
  const logs:string[]=[]
  t.mock.method(console,'log',(...args:unknown[])=>logs.push(args.join(' ')))
  const lines=['6','5,50','0,12','1','1','Mar','Sol','1','rolar','custo','pausa','sair']
  const ask=async()=>{assert.ok(lines.length);return lines.shift()!}
  try {
    process.env.OPENAI_API_KEY='ficticia'
    await adventureMenu(db,ask,async()=>2,'23')
    db.close()
    const resumed=open()
    lines.push('voltar',...Array(5).fill(['2','rolar']).flat())
    await adventureMenu(resumed,ask,async()=>2,'17')
    const run=new Lighthouse(resumed).state(2)
    assert.equal(run.turno,6)
    assert.equal(run.chamadas,2)
    assert.equal(calls,0)
    const out=logs.join('\n')
    assert.match(out,/Aviso de saldo baixo · sessão/)
    assert.match(out,/Próxima chamada bloqueada · sessão/)
    assert.match(out,/A mesa continua no modo local/)
    assert.match(out,/estimativa por tokens R\$ 0,004538/)
    assert.equal(logs.filter(s=>s.startsWith('Mestre simulado')).length,2)
    assert.doesNotMatch(out,/ficticia/)
  } finally {
    if(before===undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY=before
  }
})
