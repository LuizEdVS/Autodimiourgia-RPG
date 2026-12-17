import { app } from '../src/storage.ts'
import { inspectIndex } from './privacy.ts'
try {
  console.log('Índice revisado: ' + inspectIndex(app) + ' arquivos públicos dentro das regras.')
  console.log('Revise também git diff --cached. O filtro não identifica histórias ou todos os segredos.')
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Verificação interrompida.')
  process.exitCode=1
}
