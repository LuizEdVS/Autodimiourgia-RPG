import { discordDemo } from './discordDemo.ts'
import { backupControl,backups,restore } from './backups.ts'
import { sessionMenu } from './sessions.ts'
import { adventureMenu } from './adventureMenu.ts'
import { createInterface } from 'node:readline'
import { dirname,join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Campaigns } from './campaigns.ts'
import { memoryMenu } from './memoryMenu.ts'
import { familyMenu } from './familyMenu.ts'
import { Generations } from './generations.ts'
import { legacyDemo } from './legacyDemo.ts'

export async function menu(file:string) {
  const db=new DatabaseSync(file)
  const game=new Campaigns(db)
  const save=backupControl(db,file)
  const terminal=createInterface({input:process.stdin,output:process.stdout,crlfDelay:Infinity})
  const lines=terminal[Symbol.asyncIterator]()
  const stop=Symbol('fim')
  const read=async(label:string)=>{
    process.stdout.write(label+' > ')
    const line=await lines.next()
    if(line.done) throw stop
    return line.value.trim()
  }
  const ask=async(label:string)=>{
    const value=await read(label)
    if (!value) throw Error('Entrada vazia. Operação cancelada.')
    return value
  }
  const number=async(label:string)=>{
    const n=Number(await ask(label))
    if (!Number.isSafeInteger(n)) throw Error('Informe um número inteiro.')
    return n
  }
  const choose=async(rows:{[key:string]:unknown}[],label:string)=>{
    if(!rows.length) throw Error('Nenhum registro. Crie um primeiro.')
    console.table(rows)
    const id=await number(label+' (id)')
    if(!rows.some(r=>r.id===id)) throw Error('ID indisponível.')
    return id
  }
  let campaign=0,actor=0
  try {
    console.log('\nAUTODIMIOURGIA RPG   |   0.8.0-beta.1   |   Administração local')
    console.log('Cada ação confirmada é salva automaticamente. Use dados fictícios em demonstrações.')
    for (;;) {
      try {
        console.log('\n1 Criar campanha    2 Abrir campanha   3 Novo jogador   0 Sair')
        console.log('15 Demonstração isolada · Duas vilas, trinta anos depois')
        console.log('16 Jogar O Farol das Marés   17 Retomar aventura   18 Nova com IA (opcional)')
        console.log('20 Criar cópia de segurança   21 Restaurar em outra pasta   22 Simular Discord')
        console.log('23 Simular mestre e orçamento em reais · sem API   |   Bot real: abra DISCORD.cmd')
        const current=campaign?game.scene(campaign):undefined
        if (current) {
          const name=game.list().find(c=>c.id===campaign)?.nome
          console.log('\n%s  |  Temporada %s · Sessão %s',name,current.temporada,current.numero)
          console.log('%s · %s  —  %s',current.lugar,current.data_jogo,current.descricao)
          console.log('4 Criar ficha       5 Selecionar ficha     6 Diário da mesa     7 Avançar sessão')
          console.log('13 NPCs e memórias · administração privada')
          console.log('14 Famílias e calendário · Ano',new Generations(db,campaign).clock().year)
          console.log('19 Resumo, retomada e pendências')
          if (actor) {
            const sheet=game.sheet(campaign,actor)
            console.log('\n%s · Vida %s · Inventário: %s',sheet.nome,sheet.vida,
              sheet.itens.map(i=>String(i.quantidade)+' × '+i.nome).join(', ')||'vazio')
            console.log('8 Itens   9 Vida   10 Cena   11 Anotar   12 Consultar notas privadas')
          }
        }
        const option=await ask('Opção')
        if (option==='0') break
        if (option==='22') {discordDemo();continue}
        if (option==='20') { save(true); continue }
        if (option==='21') {
          const list=backups(file)
          const pick=await choose(list,'Cópia de todas as campanhas')
          const destination=await ask('Caminho absoluto de uma pasta vazia, sem aspas')
          const result=restore(join(dirname(file),'backups',list[pick-1].pasta),destination)
          console.log('Instalação restaurada em',result.program)
          console.log('A mesa atual continua no banco de origem.')
          continue
        }
        if (['16','17','18','23'].includes(option)) {
          await adventureMenu(db,read,choose,option)
          save()
          continue
        }
        if (option==='15') { legacyDemo(); continue }
        if (option==='1') {
          campaign=game.create(await ask('Campanha'),await ask('Universo'),await ask('Sistema'),await ask('Versão das regras'))
          actor=0
        } else if (option==='2') {
          campaign=await choose(game.list(),'Campanha')
          actor=0
        } else if (option==='3') {
          console.log('Jogador cadastrado com ID',game.player(await ask('Apelido')))
        } else if (current) {
          const session=Number(current.sessao)
          if(option==='19') await sessionMenu(db,campaign,ask,choose)
          else if(option==='13') await memoryMenu(db,campaign,ask,choose)
          else if(option==='14') await familyMenu(db,campaign,ask,number,choose,dirname(file))
          else if(option==='4') {
            const player=await choose(game.players(),'Jogador')
            actor=game.character(campaign,player,await ask('Personagem'),await number('Vida inicial'))
          } else if(option==='5') actor=await choose(game.characters(campaign),'Personagem')
          else if(option==='6') console.table(game.journal(campaign))
          else if(option==='7') {
            const next=await ask('Digite S para nova sessão ou T para nova temporada. Outra tecla cancela')
            if (/^[st]$/i.test(next)) {
              save(true)
              game.advance(campaign,session,next.toUpperCase()==='T')
            }
          } else if(actor) {
            const base={campanha:campaign,ator:actor,sessao:session,chave:randomUUID(),acesso:'mesa' as const}
            if(option==='8') {
              const item=await ask('Item'), quantidade=await number('Quantidade a adicionar (+) ou retirar (-)')
              game.record({...base,texto:'Inventário · '+item+' ('+quantidade+')',mudanca:{item,quantidade}})
            } else if(option==='9') {
              const vida=await number('Nova vida')
              game.record({...base,texto:'Vida atualizada para '+vida,mudanca:{vida}})
            } else if(option==='10') {
              const lugar=await ask('Lugar'),data=await ask('Data no jogo'),descricao=await ask('Cena pública')
              game.record({...base,texto:descricao,cena:{lugar,data,descricao}})
            } else if(option==='11') {
              const access=await ask('Destino (mesa, individual ou mestre)')
              if(access!=='mesa' && access!=='individual' && access!=='mestre') throw Error('Destino inválido.')
              game.record({...base,acesso:access,texto:await ask('Nota')})
            } else if(option==='12') {
              const access=await ask('Visível neste terminal. Digite individual ou mestre')
              if(access==='individual'||access==='mestre') console.table(game.journal(campaign,access,actor))
            } else console.log('Use uma opção do menu.')
          } else console.log('Selecione ou crie uma ficha.')
        } else console.log('Escolha uma campanha primeiro.')
      } catch(error) {
        if(error===stop) break
        console.error(error instanceof Error ? error.message : 'Falha ao executar a operação.')
      }
    }
  } finally {
    terminal.close()
    try {save()} finally {db.close()}
  }
}
