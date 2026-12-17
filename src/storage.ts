import { existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { upgrade } from './schema.ts'

export const app = realpathSync(fileURLToPath(new URL('../', import.meta.url)))

function inside(parent: string, child: string) {
  const part = relative(parent, child)
  return !isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep)
}

// Resolve os antecessores que já existem, inclusive junções do Windows.
function canonical(target: string): string {
  if (lstatSync(target, {throwIfNoEntry: false})) return realpathSync(target)
  const base = dirname(target)
  if (base === target) throw Error('Unidade indisponível.')
  return resolve(canonical(base), relative(base, target))
}

export function validateFolder(target: string, code = app) {
  if (!target.trim() || !isAbsolute(target)) throw Error('Informe um caminho absoluto para os dados.')
  const path = canonical(resolve(target))
  const root = realpathSync(code)
  if (inside(root, path) || inside(path, root)) throw Error('Mantenha dados e código em pastas separadas.')
  for (let dir = path; ; dir = dirname(dir)) {
    if (lstatSync(join(dir, '.git'), {throwIfNoEntry: false})) throw Error('Pasta de dados dentro de um repositório Git.')
    if (dir === dirname(dir)) break
  }
  return path
}

function folder(path: string) {
  const previous = lstatSync(path, {throwIfNoEntry:false})
  if (previous && (!previous.isDirectory() || previous.isSymbolicLink())) throw Error('Pasta privada inválida ou redirecionada.')
  if (!previous) mkdirSync(path, {recursive:true, mode:0o700})
}

export function initialize(target: string, code = app) {
  const path = validateFolder(target, code)
  folder(path)
  if (validateFolder(path, code) !== path) throw Error('Mudança no caminho de dados.')
  const name = 'autodimiourgia.db'
  const file = join(path, name)
  for (const suffix of ['', '-shm', '-wal', '-journal']) {
    const info = lstatSync(file + suffix, {throwIfNoEntry:false})
    if (info && (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)) throw Error('Arquivo do banco redirecionado ou inválido.')
  }
  const existing = existsSync(file)
  if (existing) {
    const check = new DatabaseSync(file, {readOnly:true})
    try {
      const row = check.prepare("SELECT valor FROM metadados WHERE chave='aplicacao'").get()
      const version = check.prepare('PRAGMA user_version').get()?.user_version
      if (row?.valor !== 'autodimiourgia' || (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5))
        throw Error('Banco não reconhecido ou de outra versão.')
    } finally { check.close() }
  }
  for (const item of ['campanhas','jogadores','memorias','mapas','imagens','transcricoes','backups','configuracoes','sistemas_personalizados','agentes_personalizados'])
    folder(join(path,item))
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
    if (!existing) {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE metadados (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
        INSERT INTO metadados VALUES ('aplicacao','autodimiourgia');
        PRAGMA user_version = 1;
        COMMIT;`)
    }
    upgrade(db, path, existing)
  } finally { db.close() }
  return {path, existing, file}
}
