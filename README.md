# Révision M2 MIAGE

[![Tests OK](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/tests.yml)

[![Sonar & Coverage](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/sonar.yml/badge.svg?branch=main)](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/sonar.yml)

[![Maintenabilité](https://sonarcloud.io/api/project_badges/measure?project=nourelislm93700_revision-m2-miage&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage) [![Lignes dupliquées](https://sonarcloud.io/api/project_badges/measure?project=nourelislm93700_revision-m2-miage&metric=duplicated_lines_density)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage) [![Fiabilité](https://sonarcloud.io/api/project_badges/measure?project=nourelislm93700_revision-m2-miage&metric=reliability_rating)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage) [![Couverture](https://sonarcloud.io/api/project_badges/measure?project=nourelislm93700_revision-m2-miage&metric=coverage)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage) [![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=nourelislm93700_revision-m2-miage&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage) [![Lignes de code](https://sonarcloud.io/api/project_badges/measure?project=nourelislm93700_revision-m2-miage&metric=ncloc)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage)

[![Quality Gate](https://sonarcloud.io/api/project_badges/quality_gate?project=nourelislm93700_revision-m2-miage)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage) [![Scanned on SonarQube](https://sonarcloud.io/images/project_badges/sonarcloud-light.svg)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage)

Site de révision interactif pour le M2 MIAGE (Paris Nanterre). Trois objectifs : expliquer les notions, lire un code ligne par ligne, puis **écrire soi-même** le code essentiel de chaque TD.

![Accueil](docs/captures/accueil.png)

## Lancer le site

Avec [Docker Desktop](https://www.docker.com/products/docker-desktop/), dans le dossier du projet :

```powershell
docker compose up --build -d
```

Puis ouvrir <http://localhost:8080>. Détails : [docs/docker.md](docs/docker.md).

Sans Docker, avec Node 20.19 ou plus récent : `npm install`, puis `npm run dev`. La progression reste alors dans le navigateur.

## Contenu disponible

| Matière | Examen | Cours | TD et ateliers de code | Quiz |
| --- | --- | --- | --- | --- |
| Analyse de données | 04/01, matin | Architectures, Snowflake, Databricks, dataviz, analyse vidéo, analyse en R | TP Snowflake (34 questions, 8 ateliers), TP CinéData (20 questions, 7 ateliers) | 6 |
| TDM | 05/01, matin | Spark RDD | TP1 SQL (21 questions, 7 ateliers), TP Spark RDD (88 questions, 8 ateliers) | 5, dont les 20 questions de Révision |
| Deep Learning | 05/01, après-midi | Chapitres 1 à 11 | TP1 à TP6, TD7, TD8, TP sentiment (154 questions, 44 ateliers) | 11 |
| Recherche et développement 2 | À confirmer | Méthode empirique, projet GitSkills | Statistiques du projet (10 questions, 4 ateliers) | 1 |
| SSI, LLM, CTAQ | 18/01 et 22/01 | Après le 05/01 | Après le 05/01 | Après le 05/01 |

## Un atelier, six niveaux

Comprendre, prédire, ordonner, compléter, écrire, refaire. Un code est « acquis » seulement après les niveaux 5 et 6 réussis sans aide, à deux jours différents.

![Atelier](docs/captures/atelier.png)

## Ce qui est réel, ce qui est simulé

- **SQL** : exécuté par SQLite dans le navigateur. Les écarts avec PostgreSQL et MySQL sont signalés.
- **Spark** : simulé. Un mini-moteur écrit en Python reproduit l'API RDD, les partitions, la paresse et les shuffles. Ce n'est pas Spark, et le site le dit.
- **Snowflake et Databricks** : simulés. `STREAM`, `TASK`, `MERGE`, `COPY INTO`, `TRY_CAST` et `DYNAMIC TABLE` sont traduits vers SQLite.
- **Deep Learning et statistiques** : réels. scikit-learn, pandas, imbalanced-learn et SciPy tournent dans le navigateur. Les graphiques se tracent dans ton notebook.
- **Données** : créées pour le site, avec les colonnes des TP, sauf quand la page du TD indique les données de l’énoncé.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `frontend/` | Site : React, TypeScript, Vite, CodeMirror |
| `backend/` | API facultative (FastAPI) qui sauvegarde la progression |
| `content/` | Cours, TD et quiz en YAML, validés à la compilation |
| `docs/` | [Inventaire](docs/inventaire.md), [plan](docs/plan.md), [Docker](docs/docker.md) |

Vérifier : `npm run verifier` (types, contenu, exécution de chaque solution), `npm run e2e` (parcours dans un navigateur). Pour contribuer : [CONTRIBUTING.md](CONTRIBUTING.md).

Les supports et corrigés des professeurs ne sont pas dans ce dépôt.
