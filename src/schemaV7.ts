// Snowflakes são textos. A precisão de Number não é suficiente para IDs do Discord.
export const discordTables=(dynamic:boolean)=>`
CREATE TABLE mesas_discord (
  id INTEGER PRIMARY KEY,
  app TEXT NOT NULL, servidor TEXT NOT NULL, canal TEXT NOT NULL,
  guia TEXT NOT NULL, piloto TEXT${dynamic?'':' NOT NULL'}, nome TEXT NOT NULL,
  campanha INTEGER UNIQUE REFERENCES farol(campanha), sessao INTEGER UNIQUE,
  encerrada INTEGER NOT NULL DEFAULT 0 CHECK(encerrada IN (0,1)),
  CHECK(guia<>piloto), CHECK((campanha IS NULL)=(sessao IS NULL)),
  FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id)
) STRICT;
CREATE UNIQUE INDEX mesa_ativa ON mesas_discord(app,servidor,canal) WHERE encerrada=0;
`
export const schemaV7=discordTables(false)+`
CREATE TABLE interacoes_discord (id TEXT PRIMARY KEY) STRICT;
PRAGMA user_version=7;
`
