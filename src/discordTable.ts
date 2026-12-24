import type { DatabaseSync } from 'node:sqlite'
import { operations,type Voice } from './voice.ts'
import { legacy } from './sessions.ts'
import { Director,directions } from './director.ts'
import { atomic } from './schema.ts'
import { Lighthouse,receipt } from './lighthouse.ts'
import { clarify,interpret } from './actions.ts'

type Field={name:string,type:number,description:string,required?:boolean,max_length?:number,choices?:{name:string,value:string}[]}
const sub=(name:string,description:string,...options:Field[])=>({name,description,type:1,options})
const input=(name:string,description:string,max_length=240)=>({name,description,type:3,required:true,max_length})
const character=input('personagem','Nome fictício do seu personagem',32)
const target={name:'jogador',type:6,required:true,description:'Pessoa do servidor'}
const optional=(name:string,description:string,size:number)=>({...input(name,description,size),required:false})
export const command={
  name:'mesa',type:1,description:'O Farol das Marés · RPG solo ou em grupo',options:[
    sub('abrir','Começar sozinho ou aguardar uma pessoa',character,
      {...target,name:'parceiro',required:false},optional('limite','Vagas incluindo você, de 1 a 8. Padrão 8',1)),
    sub('adicionar','Reservar uma vaga para outra pessoa',target),
    sub('especial','Propor em privado uma participação temporária',target,...directions),
    sub('convite','Ver o acordo em privado. O anfitrião deve selecionar o jogador',{...target,required:false}),
    sub('aceitar','Consentir com os termos de /mesa convite',input('codigo','Código exibido no convite privado',8)),
    sub('recusar','Recusar o acordo antes de entrar'),
    sub('remover','Retirar um participante ou cancelar um convite',target),
    sub('sair','Ausentar-se sem apagar a ficha'),
    sub('reingressar','Voltar à mesa com sua ficha após sair'),
    sub('grupo','Consultar participantes e vagas'),
    sub('resumo','Relembrar a cena em particular'),
    sub('entrar','Aceitar o convite com um personagem',character),
    sub('cena','Mostrar a vez atual e recuperar o botão pendente'),
    sub('acao','Propor uma manobra sem rolar',input('texto','Exemplo · Examino as marcas da maré')),
    sub('corrigir','Descartar seu teste ainda sem resultado'),
    sub('ficha','Consultar sua própria ficha em resposta privada'),
    sub('historico','Rever apenas os resultados públicos dos dados',optional('pagina','Número da página',4)),
    sub('fala','Autorizar e publicar uma fala no canal de registro',input('texto','Somente esta frase será enviada ao canal de registro')),
    sub('voz','Controlar a voz e a escuta voluntária',{name:'opcao',type:3,required:true,description:'Operação',choices:operations}),
    sub('revisar','Conferir seu próprio trecho de voz antes de usar',
      {name:'usar',type:3,required:false,description:'Destino da fala',choices:[
        {name:'Ver em privado',value:'ver'},{name:'Propor ação',value:'acao'},
        {name:'Publicar fala no canal de transcrição',value:'fala'},{name:'Descartar',value:'descartar'}]},
      optional('codigo','Código do rascunho privado',8),
      optional('ajuste','Texto completo corrigido. Informe o código e deixe o destino em branco.',240)),
    sub('pausar','Suspender o turno'),sub('continuar','Continuar uma partida pausada'),
    sub('encerrar','Fechar a mesa e invalidar seus botões',input('confirmacao','Digite ENCERRAR',8))
  ]
}

export type Settings={app:string,guild:string,channel:string,host:string,narration?:string,dice?:string,transcript?:string}
export type Interaction={
  id:string,application_id:string,type:number,guild_id?:string,channel_id:string,
  member?:{user?:{id:string,bot?:boolean}},
  data:{name?:string,type?:number,custom_id?:string,component_type?:number,
    options?:{name:string,type:number,options?:{name:string,value:string}[]}[],
    resolved?:{users?:Record<string,{id:string,bot?:boolean}>}}
}
type Room={id:number,guia:string,piloto:string|null,limite:number,nome:string,campanha:number|null,sessao:number|null,encerrada:number}
type Member={usuario:string,ficha:number|null,estado:'convite'|'ativo'|'ausente'|'removido'}
type State=ReturnType<Lighthouse['state']>
type Mirror={channel:string,content:string}
type Result={content:string,after?:()=>void,private?:boolean,button?:string,copies?:Mirror[],backup?:boolean}
export const validId=(id:unknown):id is string=>typeof id==='string' && /^[1-9][0-9]{15,19}$/.test(id)
export function hidden(content:string):Result {return {content,private:true}}
const invalid=()=>hidden('Esta interação não pertence à sua mesa ou já expirou.')
const clean=(value:unknown,max:number)=>{
  if(typeof value!=='string'||value.length>max||/[\p{Cc}\p{Cf}]/u.test(value)||
    /(?:https?:\/\/|discord\.gg\/|sk-[a-z0-9_-]{12,}|ghp_|github_pat_|discord_token|openai_api_key|[\w-]{18,}\.[\w-]{5,}\.[\w-]{20,})/i.test(value)) return ''
  return value.trim()
}
const safe=(text:string)=>text.replace(/[@<>*_~`|\\]/g,'')
const title=(text:string)=>safe(clean(text,32)).trim()
const copies=(channel:string|undefined,content:string)=>channel?[{channel,content}]:[]
function prompt(s:State):Result {
  if(!s.scene) return {content:'A aventura terminou. Use /mesa historico para conferir os dados.'}
  if(s.pausa) return {content:'Mesa pausada. Use /mesa continuar.'}
  const intro='**'+s.scene.title+'** · Vez de '+safe(s.hero.nome)+'\n'
  const test=s.pending
  if(test) return {
    content:intro+'Teste de '+test.pericia+' · d20 + '+test.bonus+' contra '+test.dificuldade+'. Use /mesa corrigir para trocar.',
    button:['dado',s.campanha,s.sessao,test.pedido].join(':')
  }
  return {content:intro+s.scene.intro+'\n'+s.scene.options.map((o,i)=>(i+1)+' · '+o).join('\n')+
    '\nUse /mesa acao com uma frase ou o número da manobra.'}
}

// Apenas efeitos públicos produzidos pelo motor. Nunca ler falas, notas do mestre ou ações livres.
function recap(s:State) {
  const recent=s.history.slice(-2).map(r=>r.efeito).join(' ')
  return [recent,prompt(s).content].filter(Boolean).join('\n')
}

export class DiscordTable {
  db:DatabaseSync
  game:Lighthouse
  voice?:Voice
  config:Settings
  constructor(db:DatabaseSync,config:Settings,die?:()=>number) {
    this.db=db
    this.config=config
    this.game=new Lighthouse(db,die)
    this.db.exec('PRAGMA busy_timeout=350')
  }

  private start(room:number,host:string,name:string,partner?:string,second?:string):Result {
    const campaign=this.game.create(name,second)
    const start=this.game.state(campaign)
    this.db.prepare('UPDATE mesas_discord SET campanha=?,sessao=? WHERE id=?').run(campaign,start.sessao,room)
    const add=this.db.prepare("INSERT INTO participantes_discord VALUES (?,?,?,'ativo')")
    add.run(room,host,start.heroes[0].id)
    if(partner) add.run(room,partner,start.heroes[1].id)
    return {...prompt(start),copies:copies(this.config.narration,start.scene.intro)}
  }

  handle(event:Interaction):Result {
    const cfg=this.config,user=event.member?.user
    if(event.application_id!==cfg.app||event.guild_id!==cfg.guild||event.channel_id!==cfg.channel||
       !validId(user?.id)||user?.bot||!validId(event.id)||!event.data) return invalid()
    const entry=event.data.options?.[0]
    const button=event.type===3 && event.data.component_type===2
    if(button && typeof event.data.custom_id!=='string') return invalid()
    if(!button && (event.type!==2||event.data.type!==1||event.data.name!=='mesa'||entry?.type!==1||
      event.data.options?.length!==1||!command.options.some(o=>o.name===entry.name))) return invalid()
    let action=button?'dado':entry!.name
    const value=(name:string)=>entry?.options?.find(o=>o.name===name)?.value
    const human=(id:unknown):id is string=>{
      if(!validId(id)||id===user.id) return false
      const person=event.data.resolved?.users?.[id]
      return person?.id===id&&!person.bot
    }
    return atomic(this.db,()=>{
      const room=this.db.prepare(`SELECT * FROM mesas_discord WHERE app=? AND servidor=? AND canal=?
        ORDER BY id DESC LIMIT 1`).get(cfg.app,cfg.guild,cfg.channel) as Room|undefined
      const host=user.id===cfg.host
      const members=room?this.db.prepare('SELECT * FROM participantes_discord WHERE mesa=?').all(room.id) as Member[]:[]
      const member=members.find(m=>m.usuario===user.id)
      if(!host && (room?.campanha?!member||member.estado==='removido':room?.piloto!==user.id)) return invalid()
      if(!this.db.prepare('INSERT OR IGNORE INTO interacoes_discord VALUES (?)').run(event.id).changes)
        return hidden('Interação já recebida. Consulte /mesa cena.')
      if(action==='abrir') {
        if(!host) return invalid()
        if(room && !room.encerrada) return hidden('Já há uma mesa aberta. Consulte /mesa cena.')
        const partner=value('parceiro'),name=title(value('personagem'))
        const limit=value('limite')??'8'
        if(typeof limit!=='string'||!/^[1-8]$/.test(limit)||(partner!==undefined&&limit==='1'))
          return hidden('Use de 1 a 8 vagas contando você e o parceiro, se houver.')
        if(!name||(partner!==undefined&&!human(partner))) return hidden('Confira a pessoa e o nome fictício.')
        const id=this.db.prepare('INSERT INTO mesas_discord(app,servidor,canal,guia,piloto,nome,limite) VALUES(?,?,?,?,?,?,?)')
          .run(cfg.app,cfg.guild,cfg.channel,user.id,partner??null,name,Number(limit)).lastInsertRowid
        if(!partner) return this.start(Number(id),user.id,name)
        return {content:name+' abriu O Farol das Marés. A pessoa convidada deve usar /mesa entrar com seu personagem.'}
      }
      if(!room) return hidden('Nenhuma mesa aberta. Use /mesa abrir.')
      if(room.guia!==cfg.host) return invalid()
      const campaign=room.campanha
      if(action==='historico' && campaign && member?.estado==='ativo') {
        const state=this.game.state(campaign)
        const page=Number(value('pagina')??1),pages=Math.ceil(state.history.length/12)||1
        if(!Number.isInteger(page)||page<1||page>pages) return hidden('Página indisponível.')
        const names=new Map(state.heroes.map(h=>[h.id,safe(h.nome)]))
        const rolls=state.history.slice((page-1)*12,page*12).map(r=>names.get(r.ficha)+' · '+receipt(r))
        if(pages>1) rolls.push('Página '+page+'/'+pages+' · /mesa historico pagina')
        return {content:rolls.join('\n')||'Ainda não há rolagens.'}
      }
      if(action==='resumo'&&campaign&&member?.estado==='ativo') {
        const state=this.game.state(campaign)
        const outcomes=legacy(this.db,campaign,state.sessao)
        if(room.encerrada) return hidden(outcomes.join('\n')||'Mesa encerrada. Consulte /mesa historico.')
        return hidden([recap(state),...outcomes].join('\n'))
      }
      if(room.encerrada) return invalid()
      const director=new Director(this.db,room.id)
      if(action==='encerrar') {
        if(!host||value('confirmacao')!=='ENCERRAR') return hidden('Somente o anfitrião pode confirmar com ENCERRAR.')
        this.db.prepare('UPDATE mesas_discord SET encerrada=1 WHERE id=?').run(room.id)
        this.voice?.close()
        if(campaign) {
          director.settle(this.game,campaign,true)
          this.game.pause(campaign,true)
        }
        return {content:'Mesa encerrada. Os botões anteriores perderam a validade.',backup:true}
      }
      if(!campaign) {
        if(action!=='entrar'||host) return hidden('Aguardando /mesa entrar da pessoa convidada.')
        const name=title(value('personagem'))
        if(!name||name.toLowerCase()===room.nome.toLowerCase()) return hidden('Escolha outro nome fictício.')
        return this.start(room.id,room.guia,room.nome,user.id,name)
      }
      const s=this.game.state(campaign)
      if(s.sessao!==room.sessao||this.game.game.scene(campaign).sessao!==room.sessao||!s.scene) return invalid()
      const syncVoice=()=>{
        if(!this.voice) return
        const current=this.game.state(campaign)
        const roster=this.db.prepare("SELECT usuario FROM participantes_discord WHERE mesa=? AND estado='ativo'").all(room.id)
        this.voice.sync(roster.map(m=>String(m.usuario)),[room.id,current.sessao,current.turno,current.hero.id,current.etapa].join('/'))
      }
      const reserved=members.filter(m=>m.estado==='convite').length
      const full=s.active.length+reserved>=room.limite
      const targetId=value('jogador')
      const selected=members.find(m=>m.usuario===targetId)
      const hero=s.active.find(h=>h.id===member?.ficha)
      const agreement=director.plan(user.id)
      if(action==='convite') {
        if(!host&&targetId!==undefined) return invalid()
        const plan=host&&targetId?director.plan(targetId):agreement
        if(!plan||plan.estado==='cancelada'||plan.estado==='concluida') return hidden('Nenhum convite especial disponível.')
        return hidden(director.describe(plan,host))
      }
      if(action==='aceitar') return hidden(director.accept(user.id,value('codigo')))
      if(action==='recusar') {
        if(!agreement||member?.estado!=='convite') return invalid()
        director.cancel(agreement)
        return hidden('Convite recusado. A vaga foi liberada.')
      }
      if(action==='adicionar'||action==='especial') {
        if(!host||!human(targetId)) return invalid()
        if(director.plan(targetId)) return hidden('Já houve um acordo para esta conta. Consulte /mesa convite ou /mesa remover.')
        if(selected?.estado==='ativo'||selected?.estado==='convite') return hidden('Essa pessoa já tem uma vaga.')
        if(full) return hidden('Mesa lotada. Convites também reservam vagas.')
        if(action==='especial') {
          if(selected?.ficha) return hidden('Escolha alguém sem ficha nesta mesa.')
          return hidden(director.propose(targetId,s.etapa,value))
        }
        this.db.prepare(`INSERT INTO participantes_discord VALUES (?,?,NULL,'convite')
          ON CONFLICT(mesa,usuario) DO UPDATE SET estado='convite'`).run(room.id,targetId)
        return {content:'Vaga reservada. A pessoa convidada deve usar '+(selected?.ficha?'/mesa reingressar.':'/mesa entrar com seu personagem.')}
      }
      if(action==='entrar'||action==='reingressar') {
        if(!member||!['convite','ausente'].includes(member.estado)) return invalid()
        if(member.estado==='ausente'&&full) return hidden('Mesa lotada. Aguarde uma vaga.')
        if(agreement&&agreement.estado!=='aceita') return hidden('Veja /mesa convite e aceite os termos antes de entrar.')
        let id=member.ficha
        if(id!==null) {
          if(action!=='reingressar') return hidden('Sua ficha já existe. Use /mesa reingressar.')
          this.game.setActive(campaign,id,true)
        } else {
          if(action!=='entrar') return hidden('Use /mesa entrar com seu personagem.')
          const name=title(value('personagem'))
          if(!name||s.heroes.some(h=>h.nome.toLowerCase()===name.toLowerCase())) return hidden('Escolha outro nome fictício.')
          id=this.game.addHero(campaign,name)
        }
        this.db.prepare("UPDATE participantes_discord SET ficha=?,estado='ativo' WHERE mesa=? AND usuario=?")
          .run(id,room.id,user.id)
        if(agreement) director.activate(user.id)
        syncVoice()
        const next=this.game.state(campaign)
        const name=safe(next.active.find(h=>h.id===id)!.nome)
        const line=name+(member.ficha?' reencontra o grupo em ':' chega ao grupo em ')+s.scene.title+'.'
        this.game.game.record({campanha:campaign,sessao:s.sessao,ator:id,chave:'entrada-'+event.id,acesso:'mesa',texto:line})
        return {content:line+'\n'+recap(next),button:prompt(next).button,copies:copies(cfg.narration,line)}
      }
      if(!hero||member?.estado!=='ativo') return invalid()
      if(action==='remover'||action==='sair') {
        if(action==='remover'&&!host) return invalid()
        const leaving=action==='sair'?member:selected
        if(!leaving||leaving.usuario===room.guia||leaving.estado==='removido') return invalid()
        if(s.pausa&&s.waiting.length===1&&s.waiting[0].id===leaving.ficha)
          return hidden('Essa saída concluiria uma cena em pausa. Use /mesa continuar primeiro.')
        const special=director.plan(leaving.usuario)
        if(special) director.cancel(special)
        else this.db.prepare('UPDATE participantes_discord SET estado=? WHERE mesa=? AND usuario=?')
          .run(action==='sair'?'ausente':'removido',room.id,leaving.usuario)
        if(leaving.estado!=='ativo') return hidden('Acesso revogado.')
        const departing=s.active.find(h=>h.id===leaving.ficha)!
        const ending=this.game.setActive(campaign,departing.id,false)
        const line=safe(departing.nome)+' se afasta durante a cena “'+s.scene.title+'”.'+(ending?' '+ending:'')
        this.game.game.record({campanha:campaign,sessao:s.sessao,ator:departing.id,chave:'saida-'+event.id,
          acesso:'mesa',texto:line,cena:{lugar:s.scene.title,data:'Noite da maré',descricao:line}})
        const story=line+director.settle(this.game,campaign)
        syncVoice()
        const next=this.game.state(campaign)
        if(!next.scene) this.db.prepare('UPDATE mesas_discord SET encerrada=1 WHERE id=?').run(room.id)
        const view=prompt(next)
        if(!next.scene) this.voice?.close()
        const hint=action==='sair'&&!special&&next.scene?' Para voltar, use /mesa reingressar.':''
        return {...view,content:story+hint+'\n'+view.content,copies:copies(cfg.narration,story),backup:!next.scene}
      }
      if(action==='grupo') return hidden(s.active.map(h=>safe(h.nome)).join(' → ')+
        '\nAtivos '+s.active.length+'/'+room.limite+' · Convites '+reserved)
      if(action==='ficha')
        return hidden(safe(hero.nome)+' · Vida '+hero.vida+' · Investigar +'+hero.investigar+' · Agir +'+hero.agir+' · Convencer +'+hero.convencer+' · XP '+hero.xp)
      if(action==='voz') {
        syncVoice()
        return this.voice?.control(value('opcao')??'',user.id,safe(hero.nome),prompt(s).content,!!s.pausa)
          ??hidden('Voz indisponível. Use texto.')
      }
      if(action==='cena') return prompt(s)
      if(action==='pausar') {
        this.voice?.clear()
        this.game.pause(campaign,true)
        return {content:'Mesa pausada. As ações e os dados estão suspensos. Use /mesa continuar.'}
      }
      if(action==='continuar') {
        this.game.pause(campaign,false)
        return prompt(this.game.state(campaign))
      }
      if(s.pausa) return hidden('Mesa pausada. Nenhuma ação registrada.')
      let text=clean(value('texto'),240)
      if(action==='revisar') {
        syncVoice()
        const review=this.voice?.review(user.id,value('usar')??'ver',value('codigo'),clean,value('ajuste'))
        if(!review) return hidden('Voz indisponível. Use texto.')
        if('content' in review) return review
        action=review.action
        text=review.text
      }
      if(action==='fala') {
        if(!cfg.transcript||!text) return hidden('Canal indisponível ou texto inválido.')
        return {content:'Fala encaminhada para publicação.',private:true,
          copies:copies(cfg.transcript,safe(hero.nome)+' — '+safe(text))}
      }
      if(hero.id!==s.hero.id) return hidden('Aguarde sua vez. Você só pode rolar pela sua ficha.')
      if(action==='acao') {
        if(s.pending) return hidden('Já há um pedido. Use /mesa cena ou /mesa corrigir.')
        const move=interpret(text)
        if(!move) return hidden(clarify)
        this.game.request(campaign,hero.id,move.skill,move.description)
        return prompt(this.game.state(campaign))
      }
      if(action==='corrigir' && s.pending) {
        this.game.cancel(campaign,hero.id,s.pending.pedido)
        return prompt(this.game.state(campaign))
      }
      if(!button||!s.pending||event.data.custom_id!==prompt(s).button) return invalid()
      const {check}=this.game.roll(campaign,hero.id,s.pending.pedido)
      const roll=safe(hero.nome)+' · '+receipt(check)
      const story=check.efeito!+director.settle(this.game,campaign)
      syncVoice()
      const next=this.game.state(campaign)
      if(!next.scene) this.db.prepare('UPDATE mesas_discord SET encerrada=1 WHERE id=?').run(room.id)
      return {
        content:roll+'\n'+story+'\n\n'+prompt(next).content,
        after:this.voice?.announce(story+' '+(next.scene?.intro??'Fim da aventura.'),!next.scene),
        copies:[...copies(cfg.dice,roll),...copies(cfg.narration,story)],
        backup:!next.scene
      }
    })
  }
}
