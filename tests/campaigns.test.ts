import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { mkdtempSync, readdirSync, rmSync, readFileSync } from 'node:fs'
import { initialize, app } from '../src/storage.ts'
import { Campaigns } from '../src/campaigns.ts'

function folder(t: {after:(fn:()=>void)=>void}) {
  const root=mkdtempSync(join(tmpdir(),'autodimiourgia-v2-'))
  t.after(()=>{
    if (dirname(root)===tmpdir() && root.startsWith(join(tmpdir(),'autodimiourgia-v2-')))
      rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  return root
}

function setup(t: Parameters<typeof folder>[0]) {
  let db:DatabaseSync
  t.after(()=>{ if(db?.isOpen) db.close() })
  const root=folder(t)
  const path=initialize(root).file
  db=new DatabaseSync(path)
  const game=new Campaigns(db)
  const player=game.player('Viajante')
  const a=game.create('A ponte','Vale','Fantasia','1')
  const b=game.create('O farol','Vale','Fantasia','2')
  const hero=game.character(a,player,'Rio',12)
  const other=game.character(b,player,'Rio',18)
  const id=Number(game.scene(a).sessao)
  const event={campanha:a,ator:hero,sessao:id,chave:'pedido-1',texto:'Recebeu dois mapas',acesso:'mesa' as const,
    mudanca:{item:'Mapa',quantidade:2},cena:{lugar:'Ponte',data:'Dia 3',descricao:'Chegada à ponte'}}
  return {db,game,player,a,b,hero,other,event,path,root}
}

test('uma conta, duas fichas, dois mundos de mesmo nome e retomada após reinício',t=>{
  const {db,game,hero,other,a,b,event,root}=setup(t)
  game.record(event)
  game.record({...event,chave:'pedido-2',texto:'Recuperou vida',mudanca:{vida:15}})
  game.record({...event,chave:'pedido-3',texto:'Lembro do caminho',acesso:'individual',cena:undefined,mudanca:undefined})
  db.close()
  const db2=new DatabaseSync(initialize(root).file)
  try {
    const next=new Campaigns(db2)
    assert.equal(next.players().length,1)
    assert.deepEqual(next.list().map(c=>c.versao),['1','2'])
    assert.equal(next.scene(a).descricao,'Chegada à ponte')
    assert.equal(next.scene(b).lugar,'Início')
    assert.equal(next.sheet(a,hero).vida,15)
    assert.equal(next.sheet(b,other).vida,18)
    assert.equal(next.sheet(a,hero).itens[0].quantidade,2)
    assert.equal(next.sheet(b,other).itens.length,0)
    assert.equal(next.journal(a,'individual',hero).length,1)
    assert.equal(next.journal(b,'individual',other).length,0)
    assert.equal(next.record(event).repetido,true)
    assert.equal(next.sheet(a,hero).itens[0].quantidade,2)
  } finally {db2.close()}
})
test('idempotência entre conexões, detecção de colisão e chave por campanha',t=>{
  const {game,a,b,other,event,path}=setup(t)
  const second=new DatabaseSync(path)
  try {
    const first=game.record(event)
    const g=new Campaigns(second)
    assert.equal(g.record(event).ordem,first.ordem)
    assert.throws(()=>g.record({...event,texto:'Outra ação'}),/chave/)
    assert.equal(game.journal(a).length,1)
    assert.equal(g.record({...event,campanha:b,ator:other,sessao:Number(g.scene(b).sessao)}).repetido,false)
  } finally {second.close()}
})
test('diário, lembranças e notas do mestre têm consultas separadas',t=>{
  const {game,a,player,hero,event}=setup(t)
  const ally=game.character(a,player,'Mar',10)
  const note={...event,cena:undefined,mudanca:undefined}
  game.record(event)
  game.record({...note,chave:'2',acesso:'individual',texto:'Uma pista'})
  game.record({...note,chave:'3',acesso:'mestre',texto:'Local escondido'})
  assert.deepEqual(game.journal(a).map(x=>x.texto),[event.texto])
  assert.equal(game.journal(a,'individual',ally).length,0)
  assert.equal(game.journal(a,'individual',hero)[0].texto,'Uma pista')
  assert.equal(game.journal(a,'mestre')[0].texto,'Local escondido')
  assert.throws(()=>game.record({...event,acesso:'individual'}),/privadas/)
  assert.throws(()=>game.journal(a,'individual'))
})
test('recusa ficha e sessão de outra campanha',t=>{
  const {game,a,b,other,event}=setup(t)
  assert.throws(()=>game.record({...event,ator:other}),/fora/)
  assert.throws(()=>game.record({...event,sessao:Number(game.scene(b).sessao)}),/desatualizada/)
  assert.equal(game.journal(a).length,0)
})
test('falha de estoque desfaz o evento e preserva a cena',t=>{
  const {game,a,hero,event}=setup(t)
  assert.throws(()=>game.record({...event,mudanca:{item:'Mapa',quantidade:-1}}),/insuficiente/)
  assert.equal(game.scene(a).lugar,'Início')
  assert.equal(game.journal(a).length,0)
  game.record(event)
  game.record({...event,chave:'retirar',mudanca:{item:'Mapa',quantidade:-2}})
  assert.equal(game.sheet(a,hero).itens.length,0)
})
test('ordem, data e local persistem entre sessões e temporadas',t=>{
  const {game,a,event}=setup(t)
  game.record(event)
  const s=game.advance(a,event.sessao)
  assert.equal(game.record(event).repetido,true)
  assert.throws(()=>game.record({...event,chave:'velha'}),/desatualizada/)
  game.record({...event,chave:'nova',sessao:s,cena:undefined})
  const last=game.advance(a,s,true)
  game.record({...event,chave:'final',sessao:last,cena:undefined})
  assert.deepEqual(game.journal(a).map(x=>[x.temporada,x.sessao,x.lugar,x.data_jogo]),
    [[1,1,'Ponte','Dia 3'],[1,2,'Ponte','Dia 3'],[2,1,'Ponte','Dia 3']])
})
test('valores inválidos não alteram o estado',t=>{
  const {game,event,a}=setup(t)
  for(const n of [-2,NaN,0.5,Infinity]) assert.throws(()=>game.record({...event,mudanca:{vida:n}}))
  assert.throws(()=>game.record({...event,texto:' '}))
  assert.equal(game.journal(a).length,0)
})

function previous(root:string,conflict=false) {
  const path=join(root,'autodimiourgia.db')
  const db=new DatabaseSync(path)
  db.exec(`CREATE TABLE metadados(chave TEXT PRIMARY KEY,valor TEXT NOT NULL);
    INSERT INTO metadados VALUES ('aplicacao','autodimiourgia'),('amostra','preservada');
    PRAGMA user_version=1;`)
  if(conflict) db.exec('CREATE TABLE eventos(id INTEGER)')
  db.close()
  return path
}
test('migração de v1 cria uma única cópia íntegra e preserva metadados',t=>{
  const root=folder(t)
  previous(root)
  initialize(root)
  const path=initialize(root).file
  const dir=join(root,'backups')
  const copies=readdirSync(dir)
  assert.equal(copies.length,1)
  for(const [name,version] of [[path,10],[join(dir,copies[0]),1]] as const) {
    const db=new DatabaseSync(name,{readOnly:true})
    try {
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version,version)
      assert.equal(db.prepare("SELECT valor FROM metadados WHERE chave='amostra'").get()?.valor,'preservada')
    } finally {db.close()}
  }
})
test('falha durante a migração reverte mudanças sem deixar tabelas parciais',t=>{
  const root=folder(t)
  const path=previous(root,true)
  const old=readFileSync(path)
  assert.throws(()=>initialize(root),/already exists/)
  assert.deepEqual(readFileSync(path),old)
})
test('um banco futuro não é rebaixado',t=>{
  const root=folder(t)
  const path=previous(root)
  const db=new DatabaseSync(path)
  db.exec('PRAGMA user_version=99')
  db.close()
  const before=readFileSync(path)
  assert.throws(()=>initialize(root),/versão/)
  assert.deepEqual(readFileSync(path),before)
})

test('mesa no terminal salva, reabre e não exibe notas privadas no diário',t=>{
  const root=folder(t)
  const open=(input:string[])=>execFileSync(process.execPath,[join(app,'src/cli.ts'),'mesa'],{
    input:input.join('\n')+'\n', encoding:'utf8', env:{...process.env,AUTODIMIOURGIA_DATA_DIR:root}
  })
  open(['1','O vale','Serra','Autorais','1','3','Nuvem','4','1','Sol','20','8','Mapa','2',
    '10','Ponte','Dia 3','Uma chegada','11','mestre','Passagem secreta','0'])
  const next=open(['2','1','5','1','6','0'])
  assert.match(next,/2 × Mapa/)
  assert.match(next,/Ponte · Dia 3/)
  assert.doesNotMatch(next,/Passagem secreta/)
  assert.match(open(['2','1','5','1','12','mestre','0']),/Passagem secreta/)
})
