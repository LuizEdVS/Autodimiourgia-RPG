// A miniaventura tem sessão própria. Fichas antigas não recebem bônus inventados.
export const schemaV5 = `
CREATE TABLE farol (
  campanha INTEGER PRIMARY KEY, sessao INTEGER NOT NULL UNIQUE,
  turno INTEGER NOT NULL DEFAULT 0 CHECK(turno BETWEEN 0 AND 6),
  pausa INTEGER NOT NULL DEFAULT 0 CHECK(pausa IN (0,1)),
  teto INTEGER NOT NULL DEFAULT 0 CHECK(teto BETWEEN 0 AND 6),
  chamadas INTEGER NOT NULL DEFAULT 0 CHECK(chamadas BETWEEN 0 AND teto),
  FOREIGN KEY(campanha,sessao) REFERENCES sessoes(campanha,id)
) STRICT;
CREATE TABLE equipe (
  campanha INTEGER NOT NULL REFERENCES farol, ficha INTEGER NOT NULL,
  iniciativa INTEGER NOT NULL CHECK(iniciativa IN (0,1)),
  investigar INTEGER NOT NULL, agir INTEGER NOT NULL, convencer INTEGER NOT NULL,
  PRIMARY KEY(campanha,ficha), UNIQUE(campanha,iniciativa),
  FOREIGN KEY(campanha,ficha) REFERENCES fichas(campanha,id)
) STRICT;
CREATE TABLE testes_farol (
  pedido TEXT PRIMARY KEY, campanha INTEGER NOT NULL, ficha INTEGER NOT NULL,
  turno INTEGER NOT NULL CHECK(turno BETWEEN 0 AND 5),
  acao TEXT NOT NULL, pericia TEXT NOT NULL, bonus INTEGER NOT NULL, dificuldade INTEGER NOT NULL,
  dado INTEGER CHECK(dado BETWEEN 1 AND 20), efeito TEXT,
  reservado INTEGER NOT NULL DEFAULT 0 CHECK(reservado IN (0,1)),
  narracao TEXT, entrada INTEGER, saida INTEGER,
  UNIQUE(campanha,turno),
  FOREIGN KEY(campanha,ficha) REFERENCES equipe(campanha,ficha)
) STRICT;
PRAGMA user_version=5;
`
