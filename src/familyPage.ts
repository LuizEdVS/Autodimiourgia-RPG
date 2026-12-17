import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Generations } from './generations.ts'
import { validateFolder } from './storage.ts'

function escape(value:unknown) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;')
}

// Documento autônomo. Só usamos dados visíveis no painel familiar, sem fichas ou relatos.
export function familyPage(g:Generations,root:number) {
  const members=g.people()
  const names=new Map(members.map(p=>[p.id,p]))
  const links=g.links()
  const selected=g.person(root)
  const shown=new Set<number>()
  function render(id:number,relation:string):string {
    const person=names.get(id)!
    const name=escape(person.nome)
    if(shown.has(id)) return `<li><a href="#m${id}">${relation} · ${name} ↗</a></li>`
    shown.add(id)
    const children=links.filter(e=>e.origem===id && (e.tipo==='filiação'||e.tipo==='adoção'))
    const unions=links.filter(e=>e.tipo==='casamento' && (e.origem===id||e.destino===id))
      .map(e=>escape(e.origem===id?e.para:e.de))
    const age=person.idade===null?'Idade não cadastrada':String(person.idade)+(person.idade===1?' ano':' anos')
    const status=person.falecimento===null?age:'Faleceu no ano '+person.falecimento+' · '+age
    const header=`<small>${relation}</small><strong>${name}</strong><span>${status}</span>`+
      (unions.length?'<span>Casamento com '+unions.join(', ')+'</span>':'')
    if(!children.length) return `<li id="m${id}"><article>${header}</article></li>`
    const branches=children.map(e=>render(Number(e.destino),e.tipo==='adoção'?'Adoção':'Filiação')).join('')
    return `<li id="m${id}"><details open><summary>${header}</summary><ul>${branches}</ul></details></li>`
  }
  const tree=render(root,'Pessoa de origem')
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Descendência de ${escape(selected.nome)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f8f6ef;color:#173934;font:16px/1.55 system-ui}
main{max-width:940px;margin:0 auto;padding:clamp(18px,5vw,56px)}
header{border-bottom:2px solid #1a6656;margin-bottom:28px;padding-bottom:22px}
h1{font: bold clamp(28px,5vw,46px)/1.14 Georgia;margin:14px 0;overflow-wrap:anywhere}
small,footer{letter-spacing:.08em;color:#8d492e;text-transform:uppercase;font-size:.78rem;font-weight:650}
p{margin:.5em 0;color:#455d55}
ul{list-style:none;padding:0;margin:0}li{margin:12px 0;break-inside:avoid}
li ul{border-left:2px solid #acc3b6;padding-left:clamp(10px,3vw,34px);margin-left:clamp(5px,2vw,21px)}
summary,article,a{padding:12px 18px;background:white;border:1px solid #c6d6cb;border-radius:10px;overflow-wrap:anywhere}
summary{cursor:pointer;border-left:5px solid #1b6456}summary:hover,li:target>article,li:target>details>summary{background:#eff6ed}
strong{display:block;font:bold 23px Georgia;margin:5px 0}span{display:block;color:#455d55;font-size:.95rem}
a{display:inline-block;color:#1b6456}footer{border-top:1px solid #c6d6cb;margin-top:32px;padding:14px 0}
</style></head><body><main>
<header><small>Autodimiourgia RPG · Ano ${g.clock().year}</small>
<h1>Descendência de ${escape(selected.nome)}</h1>
<p>${shown.size-1} descendente(s). Clique nos ramos para abrir ou recolher as gerações.</p></header>
<ul>${tree}</ul><footer>Registro privado · Retrato do ano da exportação</footer></main></body></html>`
}

export function exportFamily(g:Generations,root:number,directory:string) {
  const file=join(validateFolder(directory),'familia-'+randomUUID()+'.html')
  writeFileSync(file,familyPage(g,root),{flag:'wx',mode:0o600})
  return file
}
