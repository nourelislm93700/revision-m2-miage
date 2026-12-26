import { expect, test } from './outils.ts'

const pages = ['', 'matiere/tdm', 'td/tdm/tp1-sql', 'td/tdm/tp1-sql/Q11', 'atelier/sql-top/1', 'atelier/sql-top/3', 'atelier/sql-top/5', 'td/analyse/tp-snowflake', 'atelier/snow-merge/1', 'atelier/snow-copy/5', 'td/analyse/tp-cinedata/Q8', 'atelier/cine-silver/1', 'atelier/cine-silver/3', 'cours/analyse/video/vid-s03', 'matiere/r', 'cours/r/r/r-s04', 'td/r/r-bats/Q6', 'atelier/r-types/1', 'cours/tdm/mongodb/mongo-s05', 'td/tdm/mongo-tp1/Q13', 'td/tdm/tp1-mongo/Q31', 'atelier/mongo-crud/1', 'td/tdm/mongo-tp2/Q31', 'atelier/mongo-generer/1', 'td/analyse/lac-tp', 'td/analyse/smarttraffic-tp', 'td/tdm/hadoop-tp/Q28', 'atelier/mr-jointure/1', 'cours/tdm/hadoop/had-s07', 'td/tdm/kafka-tp/Q3.3', 'cours/tdm/kafka/kaf-s07', 'td/tdm/dataframes-tp/Q13', 'cours/tdm/dataframes/df-s05', 'atelier/sdf-sql/1', 'td/tdm/flink-tp/Q3.4', 'cours/tdm/flink/fl-s06', 'atelier/fl-sink/1', 'td/dl/recurrents', 'td/llm/lab1/C', 'td/llm/lab2/C.2', 'td/llm/lab3/D.2', 'td/llm/lab4/D, Q3', 'atelier/lab4-chemin/1', 'td/llm/kgrag/E.2', 'atelier/kg-elaguer/1', 'td/llm/demo3/Échec 1', 'atelier/demo3-id/1', 'atelier/demo3-taux/5', 'td/ssi/td-bof/Q8', 'atelier/bof-pile/1', 'td/ctaq/td1-nextversion/Q1', 'atelier/ct-allpairs/1', 'td/ctaq/td2-minibuild/Q3', 'atelier/ct2-resolveur/1', 'atelier/ct2-gav/5', 'td/ctaq/td3-alloy-structure/Q8', 'atelier/ct3-resolve/1', 'atelier/ct3-naviguer/5', 'td/ctaq/td4-alloy-comportement/Q2', 'atelier/ct4-temporel/1', 'atelier/ct4-publier/5', 'cours/ctaq/alloy-01/alloy01-s01', 'cours/ctaq/alloy-04/alloy04-s01', 'atelier/lab3-sql/1', 'atelier/lab2-paragraphes/1', 'atelier/lab1-recherche/1', 'atelier/rnn-keras/1', 'atelier/kf-garanties/1', 'cours/analyse/synthese/syn-s06', 'atelier/viz-regions/1', 'atelier/mongo-index/1', 'quiz/revision', 'jeu', 'cartes', 'erreurs', 'examen', 'notebook', 'squelettes', 'reglages']

for (const p of pages) {
  test(`#/${p} : un titre, sans débordement horizontal`, async ({ page }) => {
    await page.goto(`/#/${p}`)
    await expect(page.locator('main h1, main h2').first()).toBeVisible()
    const deborde = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(deborde).toBeLessThanOrEqual(0)
  })
}
