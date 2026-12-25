import react from '@vitejs/plugin-react'
import { parse } from 'yaml'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { validerFichier } from './src/contenu/schema.ts'

/** Charge les fichiers YAML de content/ et refuse la compilation s'ils sont invalides. */
function contenuYaml(): Plugin {
  return {
    name: 'contenu-yaml',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('.yaml')) return
      const donnees = validerFichier(id, parse(code))
      return { code: `export default ${JSON.stringify(donnees)}`, map: null }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [contenuYaml(), react()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 900, sourcemap: !!process.env.COUVERTURE, minify: !process.env.COUVERTURE },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, coverage: { include: ['src/**/*.{ts,tsx}', 'scripts/logos.mjs'], exclude: ['**/*.d.ts'], reporter: ['text-summary', ['lcov', { projectRoot: '..' }]] } },
})
