# Mission de l'IA 2 : cours et quiz

Lis d'abord [CONTRIBUTING.md](../CONTRIBUTING.md). Tu écris du contenu YAML, tu ne modifies pas le code du site.

## Mise en route

1. Clone le dépôt et lance `npm install`.
2. Place les supports de cours dans `cours/` (dossier ignoré par Git). Vérifie avec `git status` qu'aucun n'apparaît.
3. Lis `frontend/src/contenu/schema.ts` : c'est le format exact, champ par champ.
4. Prends `content/tdm/quiz-revision.yaml` comme modèle de quiz.
5. `npm run verifier` doit réussir avant chaque commit.

## Ordre de travail

Les examens tombent les 04 et 05/01/2027. Respecte cet ordre, une pull request par ligne.

| Lot | Fichiers à créer | Sources |
| --- | --- | --- |
| 1 | `content/tdm/quiz-cm5.yaml`, `quiz-cm3.yaml`, `quiz-cm6.yaml`, `quiz-cm7.yaml` | TDM_cm3, cm5, cm6, cm7 |
| 2 | `content/analyse/cours-architectures.yaml`, `quiz-architectures.yaml` | Architectures_BigData_2026, intro-DataLake |
| 3 | `content/analyse/cours-snowflake.yaml`, `quiz-snowflake.yaml` | Snowflake_M2_MIAGE_2026, TP_Snowflake |
| 4 | `content/analyse/cours-databricks.yaml`, `quiz-databricks.yaml` | Cours_Databricks, TP_Databricks_CineData_CSV |
| 5 | `content/analyse/cours-dataviz.yaml`, `cours-video.yaml`, un quiz chacun | Data_Visualisation_Python, AnalyticsVideo, SmartTraffic_TP |
| 6 | `content/dl/cours-01.yaml` à `cours-04.yaml`, un quiz chacun | Cours 1 à 4 et scikit-learn |
| 7 | `content/dl/cours-05.yaml` à `cours-11.yaml`, un quiz chacun | Chapitres 5 à 11 |
| 8 | `content/analyse/cours-r.yaml`, `quiz-r.yaml` | Intro_R_tidyverse, R_purrr, Rappels_StatDes_Uni_Bi |

### Suite, pour les examens des 18 et 22/01/2027

| Lot | Fichiers à créer | Sources |
| --- | --- | --- |
| 9 | `content/ssi/cours-01.yaml` à `cours-03.yaml`, un quiz chacun | SSI_1_Concepts (153 p.), découpé selon son propre plan |
| 10 | `content/llm/cours-01.yaml` à `cours-05.yaml`, `cours-graphdb.yaml`, un quiz chacun | session1 à session5, GraphDB |
| 11 | `content/ctaq/cours-tests-01.yaml` à `cours-tests-04.yaml`, un quiz chacun | CTAQ_test_C1 à C4, slides_02-test-05-outils |
| 12 | `content/ctaq/cours-alloy-01.yaml` à `cours-alloy-04.yaml`, un quiz chacun | slides_03-alloy-00 à 04 |

Règles propres à la SSI :

- N'ouvre pas et ne cite pas le fichier « Consignes du prof » : il contient des accès.
- Aucun générateur d'attaque, aucun shellcode. On explique une faille et on écrit la version corrigée.
- Le TD buffer overflow reste côté IA 1.

Les ateliers de code (`td-*.yaml`) restent côté IA 1 : ils dépendent du moteur d'exécution.

## Qualité attendue

- **Quiz** : 12 questions et 15 cartes par cours. Au moins 4 questions sur la lecture d'un code ou un calcul. Une explication pour chaque choix, juste ou faux.
- **Cours** : 6 à 10 sections. Chacune donne la notion, un exemple concret, le piège, puis une question `verifier`. Indique les pages dans `pages`.
- **Identifiants** uniques dans tout le dépôt : `cm5-q01`, `archi-q01`, `dl05-c03`.
- Page illisible ou support absent : signale-le dans la pull request, ne devine pas.
