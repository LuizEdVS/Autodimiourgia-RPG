import type { DatabaseSync } from 'node:sqlite'
import { schemaV5 } from '../src/schemaV5.ts'
import { schemaV7 } from '../src/schemaV7.ts'

// Recria os limites físicos das tabelas antigas com dados fictícios de uma dupla.
export function legacyTable(db:DatabaseSync) {
  db.exec(`
    DROP TABLE participacoes;
    DROP TABLE participantes_discord;
    DROP INDEX mesa_ativa;
    ALTER TABLE mesas_discord RENAME TO mesas_novas;
    ALTER TABLE interacoes_discord RENAME TO interacoes_novas;
    ALTER TABLE testes_farol RENAME TO testes_novos;
    ALTER TABLE equipe RENAME TO equipe_nova;
    ALTER TABLE farol RENAME TO farol_novo;
    ${schemaV5}
    ${schemaV7}
    INSERT INTO farol SELECT campanha,sessao,turno,pausa,teto,chamadas FROM farol_novo;
    INSERT INTO equipe SELECT campanha,ficha,iniciativa,investigar,agir,convencer FROM equipe_nova;
    INSERT INTO testes_farol SELECT pedido,campanha,ficha,turno,acao,pericia,bonus,dificuldade,dado,
      efeito,reservado,narracao,entrada,saida FROM testes_novos;
    INSERT INTO mesas_discord SELECT id,app,servidor,canal,guia,piloto,nome,campanha,sessao,encerrada FROM mesas_novas;
    INSERT INTO interacoes_discord SELECT * FROM interacoes_novas;
    DROP TABLE mesas_novas;
    DROP TABLE interacoes_novas;
    DROP TABLE testes_novos;
    DROP TABLE equipe_nova;
    DROP TABLE farol_novo;
    PRAGMA user_version=8;
  `)
}
