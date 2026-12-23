// Os termos do convite ficam fora do diário e das consultas de recapitulação.
export const schemaV10=`
CREATE TABLE participacoes (
  mesa INTEGER NOT NULL, usuario TEXT NOT NULL, codigo TEXT NOT NULL UNIQUE,
  destino TEXT NOT NULL, regra TEXT NOT NULL,
  saida INTEGER NOT NULL CHECK(saida BETWEEN 1 AND 3),
  estado TEXT NOT NULL DEFAULT 'proposta'
    CHECK(estado IN ('proposta','aceita','ativa','concluida','cancelada')),
  evento INTEGER UNIQUE REFERENCES eventos(ordem), npc INTEGER REFERENCES npcs(id),
  testemunha INTEGER REFERENCES npcs(id),
  PRIMARY KEY(mesa,usuario),
  FOREIGN KEY(mesa,usuario) REFERENCES participantes_discord(mesa,usuario),
  CHECK((estado='concluida')=(evento IS NOT NULL))
) STRICT;
PRAGMA user_version=10;
`
