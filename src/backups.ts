import { createHash,randomUUID } from 'node:crypto'
import { closeSync,constants,copyFileSync,lstatSync,mkdirSync,openSync,readFileSync,readSync,
  readdirSync,realpathSync,renameSync,rmSync,writeFileSync } from 'node:fs'
import { basename,dirname,join,resolve,sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { app,initialize,validateFolder } from './storage.ts'
import { currentVersion } from './schema.ts'
import { checkDatabase } from './migration.ts'

const name='autodimiourgia.db'
const manifest='manifesto.json'
const version=JSON.parse(readFileSync(join(app,'package.json'),'utf8')).version as string

function regular(file:string) {
  const stat=lstatSync(file)
  if(!stat.isFile()||stat.nlink!==1) throw Error('Arquivo inválido ou redirecionado.')
  return stat
}

function privateDir(path:string) {
  const dir=validateFolder(path)
  if(!lstatSync(path).isDirectory() || resolve(path)!==dir) throw Error('Use a pasta privada original, sem redirecionamento.')
  return dir
}

function checksum(file:string) {
  const hash=createHash('sha256')
  const buffer=Buffer.allocUnsafe(65536)
  const fd=openSync(file,'r')
  try {
    for(;;) {
      const n=readSync(fd,buffer)
      if(!n) return hash.digest('hex')
      hash.update(buffer.subarray(0,n))
    }
  } finally {closeSync(fd)}
}

function verify(file:string,expected=currentVersion) {
  regular(file)
  for(const suffix of ['-shm','-wal','-journal']) {
    if(lstatSync(file+suffix,{throwIfNoEntry:false})) throw Error('Cópia com arquivos auxiliares inesperados.')
  }
  const db=new DatabaseSync(file,{readOnly:true})
  try {
    db.exec('PRAGMA trusted_schema=OFF')
    if(db.prepare('PRAGMA user_version').get()?.user_version!==expected ||
      db.prepare("SELECT valor FROM metadados WHERE chave='aplicacao'").get()?.valor!=='autodimiourgia')
      throw Error('Banco de outra aplicação ou versão.')
    checkDatabase(db)
    for(const table of ['jogadores','sistemas','universos','campanhas','temporadas','sessoes','fichas','itens',
      'eventos','cenas','npcs','lembrancas','pessoas','vinculos','nascimentos','encontros','farol','equipe',
      'testes_farol','pendencias',...(expected>=10?['participacoes']:[]),...(expected>=9?['participantes_discord']:[]),...(expected>=8?['orcamentos','limites_agentes','reservas']:[]),...(expected>=7?['mesas_discord','interacoes_discord']:[])]) {
      if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))
        throw Error('Estrutura incompleta na cópia.')
    }
  } finally { db.close() }
}

// Um diretório só aparece na lista depois que o banco e o manifesto estão prontos.
export function snapshot(db:DatabaseSync,file:string) {
  if(realpathSync(db.location()!)!==realpathSync(file)) throw Error('Conexão de outro banco.')
  const dir=privateDir(join(dirname(file),'backups'))
  const id=randomUUID()
  const time=new Date().toISOString()
  const tmp=join(dir,'.criando-'+id)
  const final=join(dir,'mesa-'+time.replaceAll(':','-')+'-'+id)
  mkdirSync(tmp,{mode:0o700})
  try {
    const copy=join(tmp,name)
    db.prepare('VACUUM INTO ?').run(copy)
    verify(copy)
    const metadata={programa:'autodimiourgia',versao:version,banco:currentVersion,criado:time,sha256:checksum(copy)}
    writeFileSync(join(tmp,manifest),JSON.stringify(metadata,null,2)+'\n',{flag:'wx',mode:0o600})
    renameSync(tmp,final)
    return final
  } catch(error) {
    rmSync(tmp,{force:true,recursive:true})
    throw error
  }
}

export function backups(file:string) {
  const dir=privateDir(join(dirname(file),'backups'))
  return readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&e.name.startsWith('mesa-'))
    .map(e=>e.name).sort().reverse().map((pasta,i)=>({id:i+1,pasta}))
}

// Somente módulos da instalação em uso. Nunca importar ou executar código lido do backup.
function installRuntime(target:string) {
  mkdirSync(target,{mode:0o700})
  mkdirSync(join(target,'src'),{mode:0o700})
  mkdirSync(join(target,'voz'),{mode:0o700})
  writeFileSync(join(target,'.restaurada.local.json'),'{}',{flag:'wx'})
  const sources=[
    'actions','adventureMenu','backups','budget','campaigns','cli','discord','discordApi','discordDemo','discordGateway','discordTable','discordSetup','familyMenu','familyPage','generations','legacyDemo',
    'lighthouse','memories','memoryDemo','memoryMenu','menu','migration','narrator','schema','schemaV4',
    'schemaV5','schemaV7','schemaV8','schemaV9','schemaV10','director','voice','voiceLink','speech','voiceCheck','sessions','storage','vila'
  ].map(n=>n+'.ts')
  for(const path of ['INICIAR.cmd','DISCORD.cmd','PREPARAR_VOZ.cmd','voz/package.json','voz/pnpm-lock.yaml','package.json','.gitignore',...sources.map(n=>join('src',n))]) {
    const origin=join(app,path)
    regular(origin)
    copyFileSync(origin,join(target,path),constants.COPYFILE_EXCL)
  }
}

export function restore(source:string,destination:string) {
  const dir=privateDir(source)
  const target=validateFolder(destination)
  const origin=basename(dirname(dir))==='backups'?dirname(dirname(dir)):dir
  if(target===origin || target.startsWith(origin+sep)) throw Error('Use uma pasta fora da origem.')
  if(resolve(destination)!==target) throw Error('Destino redirecionado.')
  if(lstatSync(target,{throwIfNoEntry:false}) && (!lstatSync(target).isDirectory()||readdirSync(target).length))
    throw Error('Escolha uma pasta vazia. Nenhum arquivo foi substituído.')
  const info=join(dir,manifest)
  if(regular(info).size>4096) throw Error('Manifesto inválido.')
  const data=JSON.parse(readFileSync(info,'utf8'))
  const original=join(dir,name)
  regular(original)
  if(data.programa!=='autodimiourgia'||![6,7,8,9,currentVersion].includes(data.banco)||data.sha256!==checksum(original))
    throw Error('Cópia alterada ou versão incompatível.')
  verify(original,data.banco)
  mkdirSync(target,{recursive:true,mode:0o700})
  if(privateDir(target)!==target || readdirSync(target).length) throw Error('Destino alterado.')
  const program=join(target,'Autodimiourgia RPG')
  const root=join(target,'RPG IA')
  mkdirSync(root,{mode:0o700})
  const file=join(root,name)
  copyFileSync(original,file,constants.COPYFILE_EXCL)
  if(checksum(file)!==data.sha256) throw Error('Erro ao copiar o banco.')
  verify(file,data.banco)
  initialize(root)
  installRuntime(program)
  return {program,file,version}
}

export function backupControl(db:DatabaseSync,file:string) {
  const changes=()=>db.prepare('SELECT total_changes() AS n').get()!.n
  let saved=changes()
  return (manual=false)=>{
    if(!manual && changes()===saved) return
    let path:string
    try {path=snapshot(db,file)}
    catch(error) {
      const reason=error instanceof Error?error.message:'erro inesperado'
      throw Error('Cópia de segurança indisponível. As ações confirmadas continuam no banco. '+reason)
    }
    saved=changes()
    console.log('Cópia verificada em',path)
  }
}
