import { schemaV10 } from './schemaV10.ts'
import { schemaV9 } from './schemaV9.ts'
import { schemaV8 } from './schemaV8.ts'
import { schemaV7 } from './schemaV7.ts'
import { schemaV5 } from './schemaV5.ts'
import { DatabaseSync } from 'node:sqlite'
import { checkDatabase,rehearse } from './migration.ts'
import { schemaV4 } from './schemaV4.ts'

export const schemaV2 = `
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

export const schemaV3 = `
CREATE TABLE npcs (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL REFERENCES campanhas,
  nome TEXT NOT NULL, UNIQUE(campanha,id)
) STRICT;
CREATE UNIQUE INDEX evento_da_campanha ON eventos(campanha,ordem);
CREATE TABLE lembrancas (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL, npc INTEGER NOT NULL,
  evento INTEGER NOT NULL, sessao INTEGER NOT NULL, data_jogo TEXT NOT NULL,
  local_aprendizado TEXT NOT NULL,
  origem TEXT NOT NULL CHECK(origem IN ('viu','descobriu','deduziu','ouviu')),
  anterior INTEGER, assunto TEXT NOT NULL, pista TEXT NOT NULL,
  pessoa INTEGER, grupo TEXT, certeza TEXT NOT NULL CHECK(certeza IN ('ignorada','suspeita','reconhecida')),
  confianca INTEGER NOT NULL CHECK(confianca BETWEEN 0 AND 100),
  sentimento TEXT NOT NULL CHECK(sentimento IN ('neutro','gratidão','medo','rancor','confiança')),
  UNIQUE(campanha,id),
  CHECK(pessoa IS NULL OR grupo IS NULL),
  CHECK((certeza='ignorada') = (pessoa IS NULL AND grupo IS NULL)),
  CHECK((origem IN ('viu','descobriu')) = (anterior IS NULL)),
  CHECK(certeza='reconhecida' OR sentimento='neutro'),
  FOREIGN KEY(campanha,npc) REFERENCES npcs(campanha,id),
  FOREIGN KEY(campanha,pessoa) REFERENCES fichas(campanha,id),
  FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id),
  FOREIGN KEY(campanha,evento) REFERENCES eventos(campanha,ordem),
  FOREIGN KEY(campanha,anterior) REFERENCES lembrancas(campanha,id)
) STRICT;
CREATE INDEX por_observador ON lembrancas(campanha,npc,id);
CREATE UNIQUE INDEX uma_transmissao ON lembrancas(campanha,npc,anterior)
  WHERE origem='ouviu';
PRAGMA user_version = 3;
`

export function atomic<T>(db: DatabaseSync, run:()=>T):T {
  // Compor criação de campanha, diário e rolagem na mesma transação.
  const nested=db.isTransaction
  db.exec(nested?'SAVEPOINT etapa':'BEGIN IMMEDIATE')
  try {
    const result=run()
    db.exec(nested?'RELEASE etapa':'COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec(nested?'ROLLBACK TO etapa; RELEASE etapa':'ROLLBACK')
    throw error
  }
}

export const currentVersion=10

export function upgrade(db:DatabaseSync, directory:string, existing:boolean) {
  const version=(conn:DatabaseSync)=>Number(conn.prepare('PRAGMA user_version').get()?.user_version)
  const initial=version(db)
  if(initial===currentVersion) return
  if(!Number.isInteger(initial)||initial<1||initial>currentVersion) throw Error('Versão incompatível.')
  function migrate(conn:DatabaseSync) {
    if(version(conn)!==initial) throw Error('Versão alterada durante a atualização.')
    if(initial===1) conn.exec(schemaV2)
    if(initial<=2) conn.exec(schemaV3)
    if(initial<=3) conn.exec(schemaV4)
    if(initial<=4) conn.exec(schemaV5)
    if(initial<=5) conn.exec(`
      CREATE TABLE pendencias (
        id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL, sessao INTEGER NOT NULL,
        texto TEXT NOT NULL, resolvida INTEGER NOT NULL DEFAULT 0 CHECK(resolvida IN (0,1)),
        FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id)
      ) STRICT;
      PRAGMA user_version=6;
    `)
    if(initial<=6) conn.exec(schemaV7)
    if(initial<=7) conn.exec(schemaV8)
    if(initial<=8) conn.exec(schemaV9)
    conn.exec(schemaV10)
  }
  const compare=existing?rehearse(db,directory,currentVersion,migrate):undefined
  atomic(db,()=>{
    if(version(db)===currentVersion) return
    compare?.(db)
    migrate(db)
    checkDatabase(db)
    compare?.(db)
  })
}
