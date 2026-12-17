import { join, dirname } from 'node:path'
import { app, initialize } from './storage.ts'
import { demo } from './vila.ts'
import { menu } from './menu.ts'
import { memoryDemo } from './memoryDemo.ts'
import { legacyDemo } from './legacyDemo.ts'

const [command='ajuda', ...args] = process.argv.slice(2)
try {
  if (args.length) throw Error('Use AUTODIMIOURGIA_DATA_DIR para escolher a pasta.')
  if (command === 'geracoes') {
    legacyDemo()
  } else if (command === 'memoria') {
    memoryDemo()
  } else if (command === 'vila') {
    console.log('Vila do Cedro • teste isolado em memória')
    console.log('Participantes fictícios: ' + demo())
    console.log('OK | A e B começaram idênticas. Bento foi à ponte somente em A.')
    console.log('As duas vilas foram descartadas. Nenhuma campanha foi aberta.')
  } else if (command === 'iniciar' || command === 'mesa') {
    const result = initialize(process.env.AUTODIMIOURGIA_DATA_DIR ?? join(dirname(app), 'RPG IA'))
    console.log('Autodimiourgia RPG | Etapa 05')
    console.log('Pasta privada: ' + result.path)
    console.log(result.existing ? 'Banco local reconhecido e preservado.' : 'Banco local criado.')
    if (command==='mesa') await menu(result.file)
    else console.log('Use "node src/cli.ts mesa" para abrir a mesa local.')
  } else {
    console.log('node src/cli.ts iniciar   Prepara armazenamento externo')
    console.log('node src/cli.ts mesa      Gerencia campanhas, fichas e cenas')
    console.log('node src/cli.ts vila      Testa duas vilas temporárias')
    console.log('node src/cli.ts memoria   Compara testemunhas e relatos em duas vilas')
    console.log('node src/cli.ts geracoes  Reencontra duas famílias após 30 anos')
    if (command !== 'ajuda') process.exitCode=1
  }
} catch (err) {
  console.error('Operação interrompida:', err instanceof Error ? err.message : 'falha local')
  process.exitCode=1
}
