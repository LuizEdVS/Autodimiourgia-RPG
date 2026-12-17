export const schemaV8=`
CREATE TABLE orcamentos (
  campanha INTEGER PRIMARY KEY REFERENCES campanhas,
  cotacao INTEGER NOT NULL CHECK(cotacao>0),
  total INTEGER NOT NULL CHECK(total>=0),
  por_sessao INTEGER NOT NULL CHECK(por_sessao>=0),
  simulado INTEGER NOT NULL CHECK(simulado IN (0,1)),
  criado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE limites_agentes (
  campanha INTEGER NOT NULL REFERENCES orcamentos,
  agente TEXT NOT NULL, teto INTEGER NOT NULL CHECK(teto>=0),
  PRIMARY KEY(campanha,agente)
) STRICT;
CREATE TABLE reservas (
  campanha INTEGER NOT NULL, sessao INTEGER NOT NULL, agente TEXT NOT NULL,
  pedido TEXT NOT NULL, valor INTEGER NOT NULL CHECK(valor>0),
  PRIMARY KEY(campanha,pedido),
  FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id),
  FOREIGN KEY(campanha,agente) REFERENCES limites_agentes(campanha,agente)
) STRICT;
PRAGMA user_version=8;
`
