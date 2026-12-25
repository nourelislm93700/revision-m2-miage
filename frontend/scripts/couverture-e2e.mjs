// Couverture des tests Playwright : le code compilé est ramené aux fichiers de src/.
import { CoverageReport } from 'monocart-coverage-reports'

export const optionsCouverture = {
  outputDir: 'coverage-e2e',
  reports: [['lcovonly', { file: 'lcov.info' }], 'console-summary'],
  entryFilter: (e) => e.url.includes('/assets/'),
  sourceFilter: (chemin) => /(^|\/)src\/.*\.tsx?$/.test(chemin) && !chemin.includes('node_modules'),
  sourcePath: (chemin) => `frontend/src/${chemin.split('src/').at(-1)}`,
}

export default async function fin() {
  await new CoverageReport(optionsCouverture).generate()
}
