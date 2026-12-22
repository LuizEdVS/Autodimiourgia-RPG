import { farolTables } from './schemaV5.ts'
import { discordTables } from './schemaV7.ts'

// Uma dupla antiga conserva a ordem, os pedidos e os resultados, inclusive durante uma pausa.
export const schemaV9=`
DROP INDEX mesa_ativa;
ALTER TABLE mesas_discord RENAME TO mesas_v8;
ALTER TABLE testes_farol RENAME TO testes_v8;
ALTER TABLE equipe RENAME TO equipe_v8;
ALTER TABLE farol RENAME TO farol_v8;
${farolTables(true)}
${discordTables(true)}
INSERT INTO farol SELECT * FROM farol_v8;
INSERT INTO equipe SELECT * FROM equipe_v8;
INSERT INTO testes_farol SELECT * FROM testes_v8;
INSERT INTO mesas_discord SELECT * FROM mesas_v8;
DROP TABLE mesas_v8;
DROP TABLE testes_v8;
DROP TABLE equipe_v8;
DROP TABLE farol_v8;

ALTER TABLE farol ADD COLUMN etapa INTEGER NOT NULL DEFAULT 0 CHECK(etapa BETWEEN 0 AND 3);
ALTER TABLE testes_farol ADD COLUMN etapa INTEGER NOT NULL DEFAULT 0 CHECK(etapa BETWEEN 0 AND 2);
UPDATE farol SET etapa=turno/2;
UPDATE testes_farol SET etapa=turno/2;
CREATE UNIQUE INDEX vez_na_cena ON testes_farol(campanha,etapa,ficha);
ALTER TABLE equipe ADD COLUMN ativo INTEGER NOT NULL DEFAULT 1 CHECK(ativo IN (0,1));
ALTER TABLE equipe ADD COLUMN xp INTEGER NOT NULL DEFAULT 0 CHECK(xp>=0);
ALTER TABLE mesas_discord ADD COLUMN limite INTEGER NOT NULL DEFAULT 8 CHECK(limite BETWEEN 1 AND 8);

CREATE TABLE participantes_discord (
  mesa INTEGER NOT NULL REFERENCES mesas_discord(id),
  usuario TEXT NOT NULL, ficha INTEGER REFERENCES fichas(id),
  estado TEXT NOT NULL CHECK(estado IN ('convite','ativo','ausente','removido')),
  PRIMARY KEY(mesa,usuario), UNIQUE(mesa,ficha),
  CHECK(estado NOT IN ('ativo','ausente') OR ficha IS NOT NULL)
) STRICT;
INSERT INTO participantes_discord
  SELECT m.id,CASE e.iniciativa WHEN 0 THEN m.guia ELSE m.piloto END,e.ficha,'ativo'
  FROM mesas_discord m JOIN equipe e ON e.campanha=m.campanha;
PRAGMA user_version=9;
`
