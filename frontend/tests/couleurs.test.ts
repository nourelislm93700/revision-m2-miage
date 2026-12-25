import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { colorier, colorierLignes, deviner } from '../src/composants/couleurs.ts'

const texte = (html: string) => html.replace(/<\/?span[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

describe('coloration du code', () => {
  it('devine le langage des extraits', () => {
    expect(deviner('SELECT SUM(amount)\nFROM sales')).toBe('sql')
    expect(deviner('CREATE ROLE IF NOT EXISTS MIAGE_ANALYST;')).toBe('sql')
    expect(deviner('from sklearn.svm import SVC\nmodel = SVC()')).toBe('python')
    expect(deviner('ventes %>% filter(prix > 3)')).toBe('r')
    expect(deviner('public class Cumul extends KeyedProcessFunction<String> {')).toBe('java')
    expect(deviner('db.movies.find({ year: 2010 })')).toBe('javascript')
    expect(deviner('hdfs dfs -ls /')).toBe('shell')
  })
  it('colore sans changer le texte et sans laisser passer de balise', () => {
    const code = 'if a < b and "<script>":\n\n    print(a & b)  # fin'
    expect(texte(colorier(code, 'python'))).toBe(code)
    expect(colorier(code, 'python')).not.toContain('<script>')
    expect(colorier(code, 'python')).toContain('class="c-mot"')
    expect(colorierLignes(code, 'python')).toHaveLength(3)
    expect(colorier('a <b>', 'inconnu')).toBe('a &lt;b&gt;')
  })
  it('garde intact et colore chaque extrait du contenu', () => {
    let vus = 0
    const visiter = (x: unknown, cle = '', langage?: string) => {
      if (typeof x === 'string') {
        if (cle !== 'code' && cle !== 'solution') return
        vus++
        expect(texte(colorier(x, langage))).toBe(x)
      } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) visiter(v, Array.isArray(x) ? cle : k, (x as { langage?: string }).langage ?? langage)
    }
    for (const f of globSync('../content/**/*.yaml')) visiter(parse(readFileSync(f, 'utf8')))
    expect(vus).toBeGreaterThan(300)
  })
})
