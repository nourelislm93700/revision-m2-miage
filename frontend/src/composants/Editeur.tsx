import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { indentUnit, syntaxHighlighting } from '@codemirror/language'
import { EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'
import type { Langage } from '../contenu/schema.ts'
import { modeR, surligneur } from './couleurs.ts'

const theme = EditorView.theme(
  {
    '&': { background: 'var(--code-fond)', color: 'var(--code-texte)' },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.65' },
    '.cm-content': { padding: '0.8rem 0', caretColor: '#fff' },
    '.cm-cursor': { borderLeftColor: '#fff' },
    '.cm-gutters': { background: 'transparent', color: '#9ab4bd', border: '0' },
    '.cm-activeLine, .cm-activeLineGutter': { background: '#ffffff0f' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { background: '#3d6b7c !important' },
    '.cm-tooltip': { background: '#12323f', color: '#fff', border: '1px solid #48626c' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { background: '#bd3d18', color: '#fff' },
    '.cm-matchingBracket': { background: '#ffffff33 !important', outline: 'none' },
  },
  { dark: true },
)

interface Props {
  langage: Langage
  valeur: string
  changer: (v: string) => void
  executer?: () => void
  etiquette: string
}

export function Editeur({ langage, valeur, changer, executer, etiquette }: Props) {
  const hote = useRef<HTMLDivElement>(null)
  const vue = useRef<EditorView>(null)
  const derniers = useRef({ changer, executer })
  derniers.current = { changer, executer }

  useEffect(() => {
    const v = new EditorView({
      parent: hote.current!,
      state: EditorState.create({
        doc: valeur,
        extensions: [
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => (derniers.current.executer?.(), true) }])),
          basicSetup,
          langage === 'sql' ? sql({ upperCaseKeywords: true }) : langage === 'r' ? modeR : langage === 'mongo' ? javascript() : python(),
          indentUnit.of(langage === 'r' || langage === 'mongo' ? '  ' : '    '),
          syntaxHighlighting(surligneur),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': etiquette, spellcheck: 'false' }),
          EditorView.updateListener.of((u) => u.docChanged && derniers.current.changer(u.state.doc.toString())),
        ],
      }),
    })
    vue.current = v
    return () => v.destroy()
    // L'éditeur garde son propre texte : la valeur externe est synchronisée plus bas.
    // oxlint-disable-next-line exhaustive-deps
  }, [langage, etiquette])

  useEffect(() => {
    const v = vue.current
    if (v && v.state.doc.toString() !== valeur) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: valeur } })
  }, [valeur])

  return <div className="editeur" ref={hote} />
}
