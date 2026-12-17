import { join, dirname } from 'node:path'
import { app, initialize } from './storage.ts'
import { demo } from './vila.ts'

const [command='ajuda', ...args] = process.argv.slice(2)
try {
  if (args.length) throw Error('Use AUTODIMIOURGIA_DATA_DIR para escolher a pasta.')
  if (command === 'vila') {
    console.log('Vila do Cedro • teste isolado em memória')
    console.log('Participantes fictícios: ' + demo())
    console.log('OK | A e B começaram idênticas. Bento foi à ponte somente em A.')
    console.log('As duas vilas foram descartadas. Nenhuma campanha foi aberta.')
  } else if (command === 'iniciar') {
    const result = initialize(process.env.AUTODIMIOURGIA_DATA_DIR ?? join(dirname(app), 'RPG IA'))
    console.log('Autodimiourgia RPG | Etapa 01')
    console.log('Pasta privada: ' + result.path)
    console.log(result.existing ? 'Banco local reconhecido e preservado.' : 'Banco local criado.')
    console.log('Nenhuma conexão externa. Use "node src/cli.ts vila" para a demonstração.')
  } else {
    console.log('node src/cli.ts iniciar   Prepara armazenamento externo')
    console.log('node src/cli.ts vila      Testa duas vilas temporárias')
    if (command !== 'ajuda') process.exitCode=1
  }
} catch (err) {
  console.error('Operação interrompida:', err instanceof Error ? err.message : 'falha local')
  process.exitCode=1
}
