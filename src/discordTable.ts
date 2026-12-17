import type { DatabaseSync } from 'node:sqlite'
import { atomic } from './schema.ts'
import { Lighthouse,receipt } from './lighthouse.ts'
import { clarify,interpret } from './actions.ts'

type Field={name:string,type:number,description:string,required?:boolean,max_length?:number}
const sub=(name:string,description:string,...options:Field[])=>({name,description,type:1,options})
const input=(name:string,description:string,max_length=240)=>({name,description,type:3,required:true,max_length})
const character=input('personagem','Nome fictício do seu personagem',32)
export const command={
  name:'mesa',type:1,description:'O Farol das Marés · RPG em dupla',options:[
    sub('abrir','Convidar outra pessoa para jogar',character,{name:'parceiro',type:6,required:true,description:'Quem vai pilotar o barco'}),
    sub('entrar','Aceitar o convite com um personagem',character),
    sub('cena','Mostrar a vez atual e recuperar o botão pendente'),
    sub('acao','Propor uma manobra sem rolar',input('texto','Exemplo · Examino as marcas da maré')),
    sub('corrigir','Descartar seu teste ainda sem resultado'),
    sub('ficha','Consultar sua própria ficha em resposta privada'),
    sub('historico','Rever apenas os resultados públicos dos dados'),
    sub('fala','Autorizar e publicar uma fala no canal de registro',input('texto','Somente esta frase será enviada ao canal de registro')),
    sub('pausar','Suspender o turno'),sub('retomar','Continuar a partida'),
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
type Room={id:number,guia:string,piloto:string,nome:string,campanha:number|null,sessao:number|null,encerrada:number}
type State=ReturnType<Lighthouse['state']>
type Mirror={channel:string,content:string}
type Result={content:string,private?:boolean,button?:string,copies?:Mirror[],backup?:boolean}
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
  if(s.pausa) return {content:'Mesa pausada. Use /mesa retomar.'}
  const intro='**'+s.scene.title+'** · Vez de '+safe(s.hero.nome)+'\n'
  const test=s.pending
  if(test) return {
    content:intro+'Teste de '+test.pericia+' · d20 + '+test.bonus+' contra '+test.dificuldade+'. Use /mesa corrigir para trocar.',
    button:['dado',s.campanha,s.sessao,test.pedido].join(':')
  }
  return {content:intro+s.scene.intro+'\n'+s.scene.options.map((o,i)=>(i+1)+' · '+o).join('\n')+
    '\nUse /mesa acao com uma frase ou o número da manobra.'}
}

export class DiscordTable {
  db:DatabaseSync
  game:Lighthouse
  config:Settings
  constructor(db:DatabaseSync,config:Settings,die?:()=>number) {
    this.db=db
    this.config=config
    this.game=new Lighthouse(db,die)
    this.db.exec('PRAGMA busy_timeout=350')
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
    const action=button?'dado':entry!.name
    const value=(name:string)=>entry?.options?.find(o=>o.name===name)?.value
    return atomic(this.db,()=>{
      const room=this.db.prepare(`SELECT * FROM mesas_discord WHERE app=? AND servidor=? AND canal=?
        ORDER BY id DESC LIMIT 1`).get(cfg.app,cfg.guild,cfg.channel) as Room|undefined
      const host=user.id===cfg.host
      if(!host && (!room||room.piloto!==user.id)) return invalid()
      if(!this.db.prepare('INSERT OR IGNORE INTO interacoes_discord VALUES (?)').run(event.id).changes)
        return hidden('Interação já recebida. Consulte /mesa cena.')
      if(action==='abrir') {
        if(!host) return invalid()
        if(room && !room.encerrada) return hidden('Já há uma mesa aberta. Consulte /mesa cena.')
        const partner=value('parceiro'),name=title(value('personagem'))
        const guest=partner && event.data.resolved?.users?.[partner]
        if(!validId(partner)||partner===user.id||!guest||guest.bot||guest.id!==partner||!name)
          return hidden('Escolha outra pessoa e um nome fictício válido.')
        this.db.prepare('INSERT INTO mesas_discord(app,servidor,canal,guia,piloto,nome) VALUES(?,?,?,?,?,?)')
          .run(cfg.app,cfg.guild,cfg.channel,user.id,partner,name)
        return {content:name+' abriu O Farol das Marés. A pessoa convidada deve usar /mesa entrar com seu personagem.'}
      }
      if(!room||room.guia!==cfg.host) return invalid()
      const campaign=room.campanha
      if(action==='historico' && campaign) {
        const state=this.game.state(campaign)
        const rolls=state.history.map(r=>safe(state.heroes[r.turno%2].nome)+' · '+receipt(r))
        return {content:rolls.join('\n')||'Ainda não há rolagens.'}
      }
      if(room.encerrada) return invalid()
      if(action==='encerrar') {
        if(!host||value('confirmacao')!=='ENCERRAR') return hidden('Somente o anfitrião pode confirmar com ENCERRAR.')
        this.db.prepare('UPDATE mesas_discord SET encerrada=1 WHERE id=?').run(room.id)
        if(campaign) this.game.pause(campaign,true)
        return {content:'Mesa encerrada. Os botões anteriores perderam a validade.',backup:true}
      }
      if(!campaign) {
        if(action!=='entrar'||host) return hidden('Aguardando /mesa entrar da pessoa convidada.')
        const name=title(value('personagem'))
        if(!name||name.toLowerCase()===room.nome.toLowerCase()) return hidden('Escolha outro nome fictício.')
        const id=this.game.create(room.nome,name)
        const start=this.game.state(id)
        this.db.prepare('UPDATE mesas_discord SET campanha=?,sessao=? WHERE id=?').run(id,start.sessao,room.id)
        return {...prompt(start),copies:copies(cfg.narration,start.scene.intro)}
      }
      const s=this.game.state(campaign)
      if(s.sessao!==room.sessao||this.game.game.scene(campaign).sessao!==room.sessao||!s.scene) return invalid()
      const hero=s.heroes[host?0:1]
      if(action==='ficha')
        return hidden(safe(hero.nome)+' · Vida '+hero.vida+' · Investigar +'+hero.investigar+' · Agir +'+hero.agir+' · Convencer +'+hero.convencer)
      if(action==='cena') return prompt(s)
      if(action==='pausar') {
        this.game.pause(campaign,true)
        return {content:'Mesa pausada. As ações e os dados estão suspensos.'}
      }
      if(action==='retomar') {
        this.game.pause(campaign,false)
        return prompt(this.game.state(campaign))
      }
      if(s.pausa) return hidden('Mesa pausada. Nenhuma ação registrada.')
      const text=clean(value('texto'),240)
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
      const next=this.game.state(campaign)
      if(!next.scene) this.db.prepare('UPDATE mesas_discord SET encerrada=1 WHERE id=?').run(room.id)
      return {
        content:roll+'\n'+check.efeito+'\n\n'+prompt(next).content,
        copies:[...copies(cfg.dice,roll),...copies(cfg.narration,check.efeito!)],
        backup:!next.scene
      }
    })
  }
}
