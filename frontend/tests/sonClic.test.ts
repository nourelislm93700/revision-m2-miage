import { describe, expect, it } from 'vitest'
import { clic, clicActif, reglerClic } from '../src/sonClic.ts'

describe('sonClic : son de navigation', () => {
  it('est actif par défaut', () => {
    expect(clicActif()).toBe(true)
  })
  it('ne lève jamais d’erreur, même sans sortie audio ni stockage', () => {
    expect(() => clic()).not.toThrow()
    expect(() => reglerClic(false)).not.toThrow()
    expect(() => reglerClic(true)).not.toThrow()
  })
})
