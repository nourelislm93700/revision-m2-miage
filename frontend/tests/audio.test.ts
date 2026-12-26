import { describe, expect, it } from 'vitest'
import { lirePrefs, parDefaut } from '../src/audio/preferences.ts'
import { choisirVoix, decouper, texteOral } from '../src/audio/voix.ts'
import { tousCours } from '../src/contenu/index.ts'

const v = (name: string, lang = 'fr-FR') => ({ name, lang })

describe('préférences audio', () => {
  it('coupe les sons par défaut', () => {
    expect(lirePrefs(null)).toEqual(parDefaut)
    expect(parDefaut).toMatchObject({ sons: false, commentaires: false })
  })
  it('résiste à une valeur abîmée', () => {
    expect(lirePrefs('{oups')).toEqual(parDefaut)
    expect(lirePrefs('{"voix":"autre","sons":"oui"}')).toEqual(parDefaut)
  })
  it('relit un choix enregistré', () => expect(lirePrefs('{"sons":true,"voix":"lucia"}')).toEqual({ sons: true, commentaires: false, voix: 'lucia' }))
})

describe('choix de la voix', () => {
  const windows = [v('Microsoft David', 'en-US'), v('Microsoft Hortense - French (France)'), v('Microsoft Julie - French (France)'), v('Microsoft Paul - French (France)')]
  it('prend une voix du bon genre', () => {
    expect(choisirVoix(windows, 'cj')?.name).toContain('Paul')
    expect(choisirVoix(windows, 'lucia')?.name).toContain('Hortense')
  })
  it('préfère une voix neutre, puis n’importe quelle voix française', () => {
    expect(choisirVoix([v('Hortense'), v('Google français')], 'cj')?.name).toBe('Google français')
    expect(choisirVoix([v('Hortense')], 'cj')?.name).toBe('Hortense')
  })
  it('ne prend jamais une voix étrangère', () => expect(choisirVoix([v('Paul', 'en-US')], 'cj')).toBeUndefined())
})

describe('texte à dire', () => {
  it('retire le Markdown et n’épelle ni code ni tableau', () => {
    expect(texteOral('## Titre\n\nUn **mot** et `code`.\n\n```sql\nSELECT 1\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- un [lien](http://x)')).toBe(
      'Titre. Un mot et code. Le code est à l’écran. Le tableau est à l’écran. un lien.')
  })
  it('garde les signes utiles', () => expect(texteOral('a < b et 2 * 3 * 4')).toBe('a < b et 2 * 3 * 4.'))
  it('découpe sans perdre de mot', () => {
    for (const s of tousCours.flatMap((c) => c.sections)) {
      const t = texteOral(s.texte)
      expect(decouper(t).join(' ')).toBe(t.split(/\s+/).filter(Boolean).join(' '))
      expect(t).not.toContain('```')
    }
  })
})
