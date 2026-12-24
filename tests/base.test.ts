import test from 'node:test'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync, symlinkSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { initialize, validateFolder, app } from '../src/storage.ts'
import { demo, makeVillage } from '../src/vila.ts'
import { inspectIndex } from '../tools/privacy.ts'

function fixture(t: {after: (fn:()=>void)=>void}) {
  const parent=mkdtempSync(join(tmpdir(),'autodimiourgia-test-'))
  const code=join(parent,'Programa público')
  const data=join(parent,'RPG IA')
  mkdirSync(code)
  t.after(()=>{
    if (dirname(parent)===tmpdir() && parent.startsWith(join(tmpdir(),'autodimiourgia-test-')))
      rmSync(parent,{recursive:true,force:true,maxRetries:3})
  })
  const git=(...args:string[])=>execFileSync('git',args,{cwd:code,encoding:'utf8'})
  return {parent,code,data,git}
}

test('duas cenas independentes e reproduzíveis',()=>{
  assert.equal(demo(),demo())
  const db=makeVillage()
  try {
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pessoas WHERE papel='jogador'").get()?.n,2)
    assert.equal(db.prepare("SELECT nome FROM pessoas WHERE id=(SELECT progenitor FROM pessoas WHERE nome='Rosa')").get()?.nome,'Lia')
  } finally { db.close() }
})
test('a vila ignora totalmente o diretório privado',t=>{
  const {data}=fixture(t)
  const out=execFileSync(process.execPath,[join(app,'src/cli.ts'),'vila'],{env:{...process.env,AUTODIMIOURGIA_DATA_DIR:data},encoding:'utf8'})
  assert.match(out,/somente em A/)
  assert.equal(existsSync(data),false)
})
test('o iniciador do Windows encontra o Node mesmo fora do PATH', {skip:process.platform!=='win32'}, t=>{
  const {code,data}=fixture(t)
  const env: NodeJS.ProcessEnv={
    SystemRoot:process.env.SystemRoot, PATH:join(code,'sem-node'),
    ProgramFiles:code, LOCALAPPDATA:code, USERPROFILE:code, AUTODIMIOURGIA_DATA_DIR:data
  }
  const run=()=>spawnSync(process.env.ComSpec!,['/d','/c','INICIAR.cmd teste'],{
    cwd:app,env,encoding:'utf8',timeout:15000,windowsHide:true
  })
  const missing=run()
  assert.equal(missing.status,1)
  assert.match(missing.stdout,/Node\.js 24\.12/)
  const bin=join(code,'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','bin')
  mkdirSync(bin,{recursive:true})
  fs.copyFileSync(process.execPath,join(bin,'node.exe'))
  const found=run()
  assert.equal(found.status,0,found.stderr+found.stdout)
  assert.match(found.stdout,/somente em A/)
  assert.equal(existsSync(data),false)
})
test('reiniciar preserva arquivos e banco privado',t=>{
  const {code,data}=fixture(t)
  assert.equal(initialize(data,code).existing,false)
  const marker=join(data,'campanhas','teste.txt')
  writeFileSync(marker,'preservar')
  const dbPath=join(data,'autodimiourgia.db')
  const db=new DatabaseSync(dbPath)
  db.exec("INSERT INTO metadados VALUES ('teste','preservar')")
  db.close()
  const before=readFileSync(dbPath)
  assert.equal(initialize(data,code).existing,true)
  assert.deepEqual(readFileSync(dbPath),before)
  assert.equal(readFileSync(marker,'utf8'),'preservar')
  assert.deepEqual(readdirSync(code),[])
})
test('não modifica um banco desconhecido',t=>{
  const {code,data}=fixture(t)
  mkdirSync(data)
  const file=join(data,'autodimiourgia.db')
  writeFileSync(file,'arquivo preexistente')
  assert.throws(()=>initialize(data,code))
  assert.equal(readFileSync(file,'utf8'),'arquivo preexistente')
})
test('recusa o próprio código, ancestrais, subpastas e caminho relativo',t=>{
  const {code,parent}=fixture(t)
  for (const path of [parent,code,join(code,'pasta','dados'),'pasta'])
    assert.throws(()=>validateFolder(path,code))
  assert.deepEqual(readdirSync(code),[])
})
test('recusa uma pasta particular em outro Git',t=>{
  const {code,data,parent}=fixture(t)
  mkdirSync(join(parent,'.git'))
  assert.throws(()=>initialize(data,code),/Git/)
  assert.equal(existsSync(data),false)
})
test('recusa junção apontando para dentro do código',t=>{
  const {code,data}=fixture(t)
  try {
    symlinkSync(code,data,process.platform==='win32'?'junction':'dir')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
    t.diagnostic('Sem permissão para criar junção. Simulando a resolução do caminho real.')
    mkdirSync(data)
    const original=fs.realpathSync
    const mock=t.mock.method(fs,'realpathSync',(p:string)=>p===data ? original(code) : original(p))
    syncBuiltinESMExports()
    t.after(()=>{mock.mock.restore();syncBuiltinESMExports()})
  }
  assert.throws(()=>initialize(join(data,'dados'),code),/separadas/)
  assert.deepEqual(readdirSync(code),[])
})
test('não admite Git inicializado na pasta pai do programa',t=>{
  const {parent,code}=fixture(t)
  execFileSync('git',['init','-q'],{cwd:parent})
  assert.throws(()=>inspectIndex(code),/raiz do Git/)
})
test('ignora credenciais, bancos, transcrições e arquivos de campanha',t=>{
  const {code,git}=fixture(t)
  git('init','-q')
  writeFileSync(join(code,'.gitignore'),readFileSync(join(app,'.gitignore')))
  const names=['.env','.env.local','mesa.db','mesa.db-wal','teste.sqlite','campanhas/a.json','transcricoes/1.txt','backups/v.zip','jogadores/nome.json']
  assert.equal(git('check-ignore','--',...names).trim().split('\n').length,names.length)
})
test('índice aceita texto público e recusa uma credencial fictícia já selecionada',t=>{
  const {code,git}=fixture(t)
  git('init','-q')
  const readme=join(code,'README.md')
  writeFileSync(readme,'Manual')
  writeFileSync(join(code,'.env.example'),readFileSync(join(app,'.env.example')))
  git('add','README.md','.env.example')
  assert.equal(inspectIndex(code),2)
  writeFileSync(readme,'DISCORD_'+'TOKEN=teste-ficticio')
  git('add','README.md')
  writeFileSync(readme,'Manual')
  assert.throws(()=>inspectIndex(code),/privado/)
})
test('índice aceita LICENSE e NOTICE na raiz e verifica o conteúdo dos dois',t=>{
  const {code,git}=fixture(t)
  git('init','-q')
  for (const name of ['LICENSE','NOTICE']) {
    const file=join(code,name)
    writeFileSync(file,readFileSync(join(app,name)))
    git('add',name)
    assert.doesNotThrow(()=>inspectIndex(code))
    writeFileSync(file,'DISCORD_'+'TOKEN=teste-ficticio')
    git('add',name)
    assert.throws(()=>inspectIndex(code),/privado/)
    writeFileSync(file,readFileSync(join(app,name)))
    git('add',name)
  }
  writeFileSync(join(code,'NOTICE.local'),'privado')
  git('add','-f','NOTICE.local')
  assert.throws(()=>inspectIndex(code),/lista pública/)
})
test('recusa um arquivo privado incluído à força no índice',t=>{
  const {code,git}=fixture(t)
  git('init','-q')
  writeFileSync(join(code,'.env'),'teste')
  git('add','-f','.env')
  assert.throws(()=>inspectIndex(code),/lista pública/)
})
test('índice recusa IDs de servidores preenchidos no modelo público',t=>{
  const {code,git}=fixture(t)
  git('init','-q')
  writeFileSync(join(code,'.env.example'),'DISCORD_'+'GUILD_ID=111111111111111111')
  git('add','.env.example')
  assert.throws(()=>inspectIndex(code),/privado/)
})
