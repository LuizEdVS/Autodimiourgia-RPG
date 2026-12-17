import { createHash,randomUUID } from 'node:crypto'
import { copyFileSync,constants,rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function checkDatabase(db:DatabaseSync) {
  if(db.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok' ||
    db.prepare('PRAGMA foreign_key_check').get()) throw Error('Falha de integridade no banco.')
}

function fields(db:DatabaseSync) {
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
  return tables.map(({name})=>{
    const columns=db.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid').all(name)
    const quote=(v:unknown)=>'"'+String(v).replaceAll('"','""')+'"'
    const list=columns.map(c=>quote(c.name)).join(',')
    return 'SELECT '+list+' FROM '+quote(name)+' ORDER BY '+list
  })
}

// A comparação usa todas as colunas que já existiam, mesmo após um ALTER TABLE.
// Só o hash fica em memória. Nenhum valor privado é impresso no terminal.
function digest(db:DatabaseSync,queries:string[]) {
  const hash=createHash('sha256')
  for(const sql of queries) {
    hash.update(sql)
    const rows=db.prepare(sql)
    rows.setReadBigInts(true)
    for(const row of rows.iterate()) {
      hash.update(JSON.stringify(row,(_,v)=>typeof v==='bigint'?{integer:String(v)}:v)+'\n')
    }
  }
  return hash.digest('hex')
}

export function rehearse(db:DatabaseSync,directory:string,target:number,apply:(copy:DatabaseSync)=>void) {
  const id=randomUUID()
  const original=join(directory,'backups','antes-v'+target+'-'+id+'.db')
  const trial=join(directory,'backups','ensaio-'+id+'.db')
  db.prepare('VACUUM INTO ?').run(original)
  copyFileSync(original,trial,constants.COPYFILE_EXCL)
  try {
    const copy=new DatabaseSync(trial)
    try {
      copy.exec('PRAGMA foreign_keys=ON')
      checkDatabase(copy)
      const queries=fields(copy)
      const before=digest(copy,queries)
      function compare(database:DatabaseSync) {
        if(digest(database,queries)!==before)
          throw Error('Dados divergentes durante a migração. Banco original preservado.')
      }
      apply(copy)
      checkDatabase(copy)
      compare(copy)
      return compare
    } finally {copy.close()}
  } finally {rmSync(trial,{force:true})}
}
