import { DatabaseSync } from 'node:sqlite'
import { deepStrictEqual, notDeepStrictEqual } from 'node:assert/strict'

export function makeVillage() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE pessoas (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, papel TEXT NOT NULL,
    progenitor TEXT REFERENCES pessoas(id), local TEXT NOT NULL DEFAULT 'Vila do Cedro'
  );
  INSERT INTO pessoas (id,nome,papel,progenitor) VALUES
    ('p1','Ari','jogador',NULL), ('p2','Suri','jogador',NULL),
    ('n1','Bento','avô',NULL), ('n2','Lia','filha','n1'),
    ('n3','Rosa','neta','n2'), ('n4','Nilo','comerciante',NULL);`)
  return db
}

export function demo() {
  const a = makeVillage()
  const b = makeVillage()
  const scene = (db: DatabaseSync) => db.prepare('SELECT * FROM pessoas ORDER BY id').all()
  try {
    const before = scene(b)
    deepStrictEqual(scene(a), before)
    a.prepare("UPDATE pessoas SET local = 'Ponte' WHERE id = 'n1'").run()
    deepStrictEqual(scene(b), before)
    notDeepStrictEqual(scene(a), before)
    return before.map(row=>row.nome).join(', ')
  } finally { a.close(); b.close() }
}
