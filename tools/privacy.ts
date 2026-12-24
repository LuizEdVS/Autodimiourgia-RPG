import { execFileSync } from 'node:child_process'

const allowed = /^(?:\.github\/workflows\/testes\.yml|\.env\.example|\.gitignore|\.gitattributes|voz\/(?:package\.json|pnpm-lock\.yaml)|PREPARAR_VOZ\.cmd|README\.md|CONTRIBUTING\.md|LICENSE|NOTICE|INICIAR\.cmd|DISCORD\.cmd|package\.json|(?:src|tools|tests)\/[A-Za-z0-9_.-]+\.ts|docs\/[A-Za-z0-9_-]+\.md)$/
const credential = /(?:^|\n)[ \t]*(?:OPENAI_API_KEY|DISCORD_TOKEN|DISCORD_[A-Z_]+_ID|AUTODIMIOURGIA_DATA_DIR)[ \t]*=[ \t]*[^\r\n\s]+|(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{18,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|[A-Z]:[\\/]Users[\\/][^\\/\s]+[\\/]/i

export function inspectIndex(root:string) {
  const git = (...args:string[])=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024})
  if (git('rev-parse','--is-inside-work-tree').trim()!=='true' || git('rev-parse','--show-prefix').trim()!=='')
    throw Error('A raiz do Git deve ser apenas o projeto público.')
  const entries=git('ls-files','--stage','-z').split('\0').filter(Boolean)
  if (!entries.length) throw Error('Nenhum arquivo no índice do Git. Selecione os arquivos públicos primeiro.')
  for (const entry of entries) {
    const [meta,name]=entry.split('\t',2)
    const [mode,hash,stage]=meta.split(' ')
    if (!/^100(644|755)$/.test(mode) || stage!=='0' || !allowed.test(name) || entry.includes('\n') || entry.split('\t').length!==2)
      throw Error('Arquivo, link ou conflito fora da lista pública. Revise git status.')
    const body=git('cat-file','blob',hash)
    if (body.includes('\0') || credential.test(body)) throw Error('Conteúdo privado ou binário possível em '+name)
  }
  return entries.length
}
