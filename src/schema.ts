import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const schema = `
CREATE TABLE jogadores (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL
) STRICT;
CREATE TABLE sistemas (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL, versao TEXT NOT NULL,
  UNIQUE(nome, versao)
) STRICT;
CREATE TABLE universos (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL
) STRICT;
CREATE TABLE campanhas (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL,
  universo INTEGER NOT NULL REFERENCES universos,
  sistema INTEGER NOT NULL REFERENCES sistemas
) STRICT;
CREATE TABLE temporadas (
  campanha INTEGER NOT NULL REFERENCES campanhas,
  numero INTEGER NOT NULL CHECK(numero > 0),
  PRIMARY KEY (campanha,numero)
) STRICT;
CREATE TABLE sessoes (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL, temporada INTEGER NOT NULL,
  numero INTEGER NOT NULL CHECK(numero > 0),
  FOREIGN KEY(campanha,temporada) REFERENCES temporadas(campanha,numero),
  UNIQUE(campanha,temporada,numero), UNIQUE(campanha,id)
) STRICT;
CREATE TABLE fichas (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL REFERENCES campanhas,
  jogador INTEGER NOT NULL REFERENCES jogadores, nome TEXT NOT NULL,
  vida INTEGER NOT NULL CHECK(vida >= 0),
  UNIQUE(campanha,id)
) STRICT;
CREATE TABLE itens (
  ficha INTEGER NOT NULL REFERENCES fichas,
  nome TEXT NOT NULL, quantidade INTEGER NOT NULL CHECK(quantidade > 0),
  PRIMARY KEY(ficha,nome)
) STRICT;
CREATE TABLE eventos (
  ordem INTEGER PRIMARY KEY, campanha INTEGER NOT NULL,
  chave TEXT NOT NULL, sessao INTEGER NOT NULL, ator INTEGER NOT NULL,
  lugar TEXT NOT NULL, data_jogo TEXT NOT NULL, texto TEXT NOT NULL,
  acesso TEXT NOT NULL CHECK(acesso IN ('mesa','individual','mestre')),
  mudanca TEXT NOT NULL, criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campanha,chave),
  FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id),
  FOREIGN KEY(campanha,ator) REFERENCES fichas(campanha,id)
) STRICT;
CREATE INDEX historico ON eventos(campanha,acesso,ordem);
CREATE TABLE cenas (
  campanha INTEGER PRIMARY KEY REFERENCES campanhas,
  sessao INTEGER NOT NULL, lugar TEXT NOT NULL, data_jogo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id)
) STRICT;
PRAGMA user_version = 2;
`

export function atomic<T>(db: DatabaseSync, run:()=>T):T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result=run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}

export function upgrade(db:DatabaseSync, directory:string, existing:boolean) {
  const version = () => db.prepare('PRAGMA user_version').get()?.user_version
  if (version() === 2) return
  if (version() !== 1) throw Error('Versão incompatível.')
  if (existing) {
    const backup = join(directory,'backups','antes-v2-'+randomUUID()+'.db')
    db.prepare('VACUUM INTO ?').run(backup)
    const copy = new DatabaseSync(backup,{readOnly:true})
    try {
      if (copy.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok')
        throw Error('Cópia de segurança inválida.')
    } finally { copy.close() }
  }
  atomic(db,()=>{
    if (version() === 2) return
    if (version() !== 1) throw Error('Versão alterada durante a atualização.')
    db.exec(schema)
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Falha de integridade.')
  })
}
