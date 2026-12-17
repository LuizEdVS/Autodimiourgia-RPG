import { skills,type Skill } from './lighthouse.ts'

// Verbos em primeira pessoa ou no infinitivo. Uma intenção incerta não cria um pedido.
const verbs:Record<Skill,RegExp>={
  investigar:/\b(?:investig(?:o|ar)|examin(?:o|ar)|procur(?:o|ar)|observ(?:o|ar)|decifr(?:o|ar)|analis(?:o|ar)|inspecion(?:o|ar)|busc(?:o|ar)|escut(?:o|ar)|estud(?:o|ar)|olh(?:o|ar)|leio|ler|achar|acho|entender)\b/,
  agir:/\b(?:ag(?:ir|o)|lan[cç](?:o|ar)|jog(?:o|ar)|cort(?:o|ar)|atac(?:o|ar)|apar(?:o|ar)|gir(?:o|ar)|pux(?:o|ar)|empurr(?:o|ar)|corr(?:o|er)|escal(?:o|ar)|pul(?:o|ar)|salt(?:o|ar)|quebr(?:o|ar)|amarr(?:o|ar)|arremess(?:o|ar)|golpe(?:io|ar)|subir|subo|uso a forca)\b/,
  convencer:/\b(?:convenc(?:o|er)|persuad(?:o|ir)|pergunt(?:o|ar)|convers(?:o|ar)|fal(?:o|ar)|cham(?:o|ar)|negoci(?:o|ar)|grit(?:o|ar)|intimid(?:o|ar)|gui(?:o|ar)|implor(?:o|ar)|peco|pedir|digo|dizer)\b/
}

export const clarify='Qual é sua intenção principal? Escolha 1 para investigar, 2 para agir ou 3 para convencer.'
export function interpret(line:string) {
  const text=line.trim()
  if(!text || text.length>240 || /[\p{Cc}\p{Cf}]/u.test(text)) return
  const number=/^([123])(?:\s+(.+))?$/.exec(text)
  if(number) return {skill:skills[Number(number[1])-1],description:number[2]??''}
  const words=text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  if(/\b(nao|nunca|talvez|ou|sem)\b/.test(words)) return
  const matched=skills.filter(skill=>verbs[skill].test(words))
  if(matched.length===1) return {skill:matched[0],description:text}
}
