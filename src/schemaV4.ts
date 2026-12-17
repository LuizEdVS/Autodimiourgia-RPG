// Ano zero é a entrada na linha do tempo. Datas narrativas antigas continuam intactas.
export const schemaV4 = `
ALTER TABLE campanhas ADD COLUMN ano INTEGER NOT NULL DEFAULT 0 CHECK(ano>=0);
ALTER TABLE campanhas ADD COLUMN mortalidade INTEGER NOT NULL DEFAULT 0 CHECK(mortalidade IN (0,1));
ALTER TABLE eventos ADD COLUMN ano INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lembrancas ADD COLUMN ano INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER ano_evento AFTER INSERT ON eventos BEGIN
  UPDATE eventos SET ano=(SELECT ano FROM campanhas WHERE id=NEW.campanha) WHERE ordem=NEW.ordem;
END;
CREATE TRIGGER ano_lembranca AFTER INSERT ON lembrancas BEGIN
  UPDATE lembrancas SET ano=(SELECT ano FROM campanhas WHERE id=NEW.campanha) WHERE id=NEW.id;
END;

CREATE TABLE pessoas (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL REFERENCES campanhas,
  npc INTEGER, ficha INTEGER, nascimento INTEGER, limite INTEGER, falecimento INTEGER,
  CHECK((npc IS NULL) <> (ficha IS NULL)),
  CHECK(limite IS NULL OR (npc IS NOT NULL AND limite>0 AND nascimento IS NOT NULL)),
  CHECK(falecimento IS NULL OR falecimento>=nascimento),
  FOREIGN KEY(campanha,npc) REFERENCES npcs(campanha,id),
  FOREIGN KEY(campanha,ficha) REFERENCES fichas(campanha,id),
  UNIQUE(campanha,id), UNIQUE(npc), UNIQUE(ficha)
) STRICT;
INSERT INTO pessoas(campanha,npc) SELECT campanha,id FROM npcs;
INSERT INTO pessoas(campanha,ficha) SELECT campanha,id FROM fichas;
CREATE TRIGGER registrar_npc AFTER INSERT ON npcs BEGIN
  INSERT INTO pessoas(campanha,npc) VALUES(NEW.campanha,NEW.id);
END;
CREATE TRIGGER registrar_ficha AFTER INSERT ON fichas BEGIN
  INSERT INTO pessoas(campanha,ficha) VALUES(NEW.campanha,NEW.id);
END;

CREATE TABLE vinculos (
  campanha INTEGER NOT NULL, origem INTEGER NOT NULL, destino INTEGER NOT NULL,
  tipo TEXT NOT NULL CHECK(tipo IN ('filiação','adoção','casamento','convivência','contato')),
  ano INTEGER NOT NULL, CHECK(origem<>destino),
  PRIMARY KEY(campanha,origem,destino,tipo),
  FOREIGN KEY(campanha,origem) REFERENCES pessoas(campanha,id),
  FOREIGN KEY(campanha,destino) REFERENCES pessoas(campanha,id)
) STRICT;
CREATE TABLE nascimentos (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL, ano INTEGER NOT NULL, nome TEXT NOT NULL,
  responsavel INTEGER NOT NULL, filho INTEGER, estado TEXT NOT NULL DEFAULT 'previsto'
    CHECK(estado IN ('previsto','realizado','cancelado')),
  UNIQUE(campanha,ano,nome,responsavel),
  FOREIGN KEY(campanha,responsavel) REFERENCES pessoas(campanha,id),
  FOREIGN KEY(campanha,filho) REFERENCES pessoas(campanha,id)
) STRICT;
CREATE UNIQUE INDEX lembranca_da_campanha ON lembrancas(campanha,id);
CREATE TABLE encontros (
  id INTEGER PRIMARY KEY, campanha INTEGER NOT NULL, ano INTEGER NOT NULL,
  anfitriao INTEGER NOT NULL, visitante INTEGER NOT NULL, lembranca INTEGER,
  sinal TEXT NOT NULL, carta INTEGER NOT NULL CHECK(carta IN (0,1)), resultado TEXT NOT NULL,
  FOREIGN KEY(campanha,anfitriao) REFERENCES pessoas(campanha,id),
  FOREIGN KEY(campanha,visitante) REFERENCES pessoas(campanha,id),
  FOREIGN KEY(campanha,lembranca) REFERENCES lembrancas(campanha,id)
) STRICT;
`
