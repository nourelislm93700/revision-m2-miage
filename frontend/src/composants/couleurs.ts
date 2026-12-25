import { pythonLanguage } from '@codemirror/lang-python'
import { SQLite } from '@codemirror/lang-sql'
import { StreamLanguage, type Language } from '@codemirror/language'
import { java } from '@codemirror/legacy-modes/mode/clike'
import { javascript } from '@codemirror/legacy-modes/mode/javascript'
import { r } from '@codemirror/legacy-modes/mode/r'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { highlightCode, tagHighlighter, tags as t } from '@lezer/highlight'

/** Une seule palette pour l'éditeur et pour le code affiché. Les couleurs sont dans base.css. */
export const surligneur = tagHighlighter([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.definitionKeyword, t.controlKeyword], class: 'c-mot' },
  { tag: [t.string, t.special(t.string), t.regexp], class: 'c-texte' },
  { tag: [t.number, t.bool, t.null, t.atom], class: 'c-nombre' },
  { tag: t.comment, class: 'c-commentaire' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.typeName, t.className, t.standard(t.name)], class: 'c-fonction' },
  { tag: [t.propertyName, t.attributeName], class: 'c-propriete' },
  { tag: [t.operator, t.arithmeticOperator, t.compareOperator, t.definitionOperator], class: 'c-operateur' },
])

export const modeR = StreamLanguage.define(r)

const langages: Record<string, Language> = {
  python: pythonLanguage,
  sql: SQLite.language,
  java: StreamLanguage.define(java),
  javascript: StreamLanguage.define(javascript),
  r: modeR,
  shell: StreamLanguage.define(shell),
}
const alias: Record<string, string> = { py: 'python', js: 'javascript', mongo: 'javascript', json: 'javascript', bash: 'shell', sh: 'shell' }

/** Devine le langage d'un extrait dont le contenu ne précise rien. */
export function deviner(code: string): string {
  if (/<-|%>%|\|>|^\s*library\(/m.test(code)) return 'r'
  if (/\bpublic (class|static|void)\b|\bnew \w+<|;\s*\n\s*\}/.test(code)) return 'java'
  if (/^\s*(select|create|insert into|merge into|update \w+ set|delete from|with \w+ as|grant|alter|copy into|show|use (warehouse|database|schema|role))\b/im.test(code) && !/^\s*(import|from \w[\w.]* import|def)\b/m.test(code)) return 'sql'
  if (/^\s*db\.\w+/m.test(code)) return 'javascript'
  if (/^\s*(\$ |docker |hdfs |hadoop |pip |npm |git |curl |openssl |kafka-|snow |cat )/m.test(code)) return 'shell'
  return 'python'
}

const proteger = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Code → HTML coloré. Tout le texte est échappé : seules des balises span sont ajoutées. */
export function colorier(code: string, langage?: string): string {
  const nom = langage ? (alias[langage] ?? langage) : deviner(code)
  if (!(nom in langages)) return proteger(code)
  let html = ''
  highlightCode(code, langages[nom].parser.parse(code), surligneur, (texte, classe) => {
    html += classe ? `<span class="${classe}">${proteger(texte)}</span>` : proteger(texte)
  }, () => (html += '\n'))
  return html
}

/** Le même HTML, une entrée par ligne : les balises ne traversent jamais un retour à la ligne. */
export const colorierLignes = (code: string, langage?: string) => colorier(code, langage).split('\n')
