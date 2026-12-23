import { setupDiscord } from './discordSetup.ts'
import { discordDemo } from './discordDemo.ts'
import { discord } from './discord.ts'
import { existsSync } from 'node:fs'
import { restore } from './backups.ts'
import { join, dirname } from 'node:path'
import { app, initialize } from './storage.ts'
import { demo } from './vila.ts'
import { menu } from './menu.ts'
import { memoryDemo } from './memoryDemo.ts'
import { legacyDemo } from './legacyDemo.ts'

const [command='ajuda', ...args] = process.argv.slice(2)
try {
  if(command==='restaurar') {
    if(args.length!==2) throw Error('Informe a pasta da cópia e uma pasta de destino vazia.')
    const result=restore(args[0],args[1])
    console.log('Instalação restaurada em',result.program)
    console.log('Banco recuperado em',result.file)
  } else if (args.length) throw Error('Use AUTODIMIOURGIA_DATA_DIR para escolher a pasta.')
  else if(command==='simular-discord') discordDemo()
  else if (command === 'geracoes') {
    legacyDemo()
  } else if (command === 'memoria') {
    memoryDemo()
  } else if (command === 'vila') {
    console.log('Vila do Cedro • teste isolado em memória')
    console.log('Participantes fictícios: ' + demo())
    console.log('OK | A e B começaram idênticas. Bento foi à ponte somente em A.')
    console.log('As duas vilas foram descartadas. Nenhuma campanha foi aberta.')
  } else if(command==='registrar') {
    await discord('',true)
  } else if (command === 'iniciar' || command === 'mesa' || command==='discord' || command==='configurar-discord') {
    const sibling=join(dirname(app),'RPG IA')
    const recovered=existsSync(join(app,'.restaurada.local.json'))
    if(recovered && !existsSync(join(sibling,'autodimiourgia.db')))
      throw Error('Banco restaurado ausente. Confira a pasta RPG IA ao lado do programa.')
    const target=recovered?sibling:(process.env.AUTODIMIOURGIA_DATA_DIR??sibling)
    if(command==='configurar-discord') await setupDiscord(target)
    else if(command==='discord') await discord(target,false)
    else {
      const result=initialize(target)
      console.log('Autodimiourgia RPG | Etapa 08')
      console.log('Pasta privada: ' + result.path)
      console.log(result.existing ? 'Banco local reconhecido e preservado.' : 'Banco local criado.')
      if (command==='mesa') await menu(result.file)
      else console.log('Use "node src/cli.ts mesa" para abrir a mesa local.')
    }
  } else {
    console.log('node src/cli.ts simular-discord  Demonstra a mesa sem rede')
    console.log('node src/cli.ts configurar-discord   Gera o convite e orienta a configuração do bot')
    console.log('node src/cli.ts registrar  Registra /mesa no servidor configurado')
    console.log('node src/cli.ts discord    Inicia o bot local')
    console.log('node src/cli.ts restaurar <cópia> <destino vazio>   Recupera a mesa sem abrir a original')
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
