import { globSync, readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
// @ts-expect-error script sans types
import { remplir } from '../scripts/logos.mjs'

const sections = (matiere: string) => globSync(`../content/${matiere}/cours-*.yaml`).flatMap((f) => (parse(readFileSync(f, 'utf8')) as { sections: { id: string }[] }).sections.map((s) => s.id))

describe('schémas SVG', () => {
  const fichiers = globSync('../content/*/schemas/*').map((f) => f.replaceAll('\\', '/'))
  it('des schémas sont présents', () => expect(fichiers.length).toBeGreaterThan(0))
  it.each(fichiers)('%s : rattaché à une section, lisible et sans danger', (f) => {
    expect(f).toMatch(/\.svg$/)
    expect(sections(f.split('/').at(-3)!)).toContain(basename(f, '.svg'))
    expect(statSync(f).size).toBeLessThan(150_000)
    const svg = readFileSync(f, 'utf8')
    expect(svg).toMatch(/<svg[^>]*\sviewBox="/)
    expect(svg.match(/<title>([^<]+)<\/title>/)?.[1].trim().length ?? 0, 'balise title').toBeGreaterThan(9)
    expect(svg.match(/<desc>([^<]+)<\/desc>/)?.[1].trim().length ?? 0, 'balise desc : le schéma raconté en phrases').toBeGreaterThan(79)
    expect(svg, 'vrai texte, pas une photo ni du code').not.toMatch(/<script|<foreignObject|<image|\son\w+=|javascript:|@import/i)
    expect(svg.replace(/xmlns(:\w+)?="[^"]*"/g, ''), 'aucune ressource externe').not.toMatch(/https?:\/\//)
    expect(svg, 'logo officiel : lance « npm run logos »').toBe(remplir(svg))
    const tailles = [...svg.matchAll(/font-size(?:=|:)\s*"?([\d.]+)/g)].map((m) => Number(m[1]))
    expect(Math.min(...tailles), 'texte trop petit').toBeGreaterThanOrEqual(14)
  })
})
