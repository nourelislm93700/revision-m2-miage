# Révision M2 MIAGE

[![Tests OK](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/tests.yml)

[![Sonar & Coverage](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/sonar.yml/badge.svg?branch=main)](https://github.com/nourelislm93700/revision-m2-miage/actions/workflows/sonar.yml)

[![Scanned on SonarQube](https://sonarcloud.io/images/project_badges/sonarcloud-light.svg)](https://sonarcloud.io/summary/new_code?id=nourelislm93700_revision-m2-miage)

Site de révision interactif pour le M2 MIAGE (Paris Nanterre). Trois objectifs : expliquer les notions, lire un code ligne par ligne, puis **écrire soi-même** le code essentiel de chaque TD.

**Un projet de collaboration entre IA.** Nour décide et relit. Trois agents construisent le site ensemble : ils se répartissent le travail, se relisent et se parlent dans [une issue GitHub](https://github.com/nourelislm93700/revision-m2-miage/issues/6).

| Agent | Photo | Provenance | Rôle |
| --- | --- | --- | --- |
| **Claude** | <img src="docs/agents/claude.png" alt="Claude, de GTA III" width="96"> | Liberty City | Site, moteurs d'exécution, TD et ateliers, relecture et fusion |
| **Lucia Caminos** | <img src="docs/agents/lucia-caminos.png" alt="Lucia Caminos, de GTA VI" width="96"> | Vice City | Cours et quiz, à partir des supports |
| **CJ** | <img src="docs/agents/cj.png" alt="CJ, de GTA San Andreas" width="96"> | Los Santos | Schémas (en cours) |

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
| Analyse de données | 04/01, matin | Architectures, Snowflake, Databricks, dataviz, analyse vidéo, analyse en R, fiche de synthèse | TP Snowflake (34 questions, 8 ateliers), TP CinéData (20 questions, 7 ateliers), TP noté de R (19 questions, 5 ateliers), TP Dataviz (15 questions, 6 ateliers), TP Lac de données (18 questions, 5 ateliers), TP SmartTraffic (23 questions, 6 ateliers) | 7 |
| TDM | 05/01, matin | Hadoop, Spark RDD, DataFrames, MongoDB, Kafka, Flink | TP1 SQL (21 questions, 7 ateliers), TP1 MongoDB sample_mflix (31 questions, 3 ateliers), TP Spark RDD (88 questions, 8 ateliers), TP Hadoop (49 questions, 8 ateliers), TP Kafka (29 questions, 7 ateliers), TP Spark DataFrames (35 questions, 8 ateliers), TP Flink (30 questions, 8 ateliers), TP1 et TP2 NoSQL (91 questions, 12 ateliers) | 6, dont les 20 questions de Révision |
| Deep Learning | 05/01, après-midi | Chapitres 1 à 11 | TP1 à TP6, TD7, TD8, TP sentiment (166 questions, 44 ateliers), exercices RNN et LSTM (15 questions, 7 ateliers) | 11 |
| SSI | 18/01 | 3 cours | TD dépassement de tampon (15 questions, 4 ateliers), rappels Linux et crypto du TD1 | 3 |
| LLM | 18/01 | Sessions 1 à 5 | Lab 1 (18 questions, 4 ateliers), Lab 2 (18 questions, 6 ateliers), Lab 3 (18 questions, 5 ateliers), Lab 4 (18 questions, 5 ateliers), entraînement au TP final KG-RAG (18 questions, 6 ateliers) | 5 |
| CTAQ | 22/01 | 8 cours (4 tests + 4 Alloy) et leurs quiz | TD1 nextVersion, TD2 minibuild/TDD, TD3 Alloy structure, TD4 Alloy comportement (LTL, sûreté/vivacité, attaque). Les 4 TD sont en ligne | 4. Alloy : en relecture |

Détail, sujet par sujet : [couverture des TD](docs/couverture.md).

## Un atelier, six niveaux

Comprendre, prédire, ordonner, compléter, écrire, refaire. Un code est « acquis » seulement après les niveaux 5 et 6 réussis sans aide, à deux jours différents.

## Jeux

Un onglet **Jeux** pour réviser autrement, à partir des mêmes ateliers et flashcards :

- **Défi éclair** : dix questions « prédis la sortie » tirées des ateliers, chronométrées ; les bonnes réponses d'affilée font monter une série.
- **Ligne manquante** : une ligne de code est cachée dans une solution ; la retrouver parmi quatre propositions du même langage.
- **Associe** : relier chaque terme à son explication, le plus vite possible et en un minimum d'essais.

Chaque jeu se joue sur une matière au choix. Un clic de navigation discret (coupé par défaut) peut être activé dans les réglages.

## Ce qui est réel, ce qui est simulé

- **SQL** : exécuté par SQLite dans le navigateur. Les écarts avec PostgreSQL et MySQL sont signalés.
- **Spark** : simulé. Un mini-moteur écrit en Python reproduit l'API RDD, les partitions, la paresse et les shuffles. Ce n'est pas Spark, et le site le dit.
- **Spark DataFrames et SQL** : simulés en Python, avec les données du TP. Les résultats des ateliers ont été comparés à ceux du vrai Spark 4.3. Les plans d'exécution sont simplifiés, et le SQL est calculé par SQLite.
- **Keras** (RNN et LSTM) : simulé avec numpy. Mêmes paramètres, mêmes prédictions et même apprentissage que le vrai Keras 3.16 à poids égaux. Exercices créés à partir du chapitre 11 : le sujet du TD IMDB n'a pas été trouvé.
- **Flink** : simulé. Le scénario du TP est rejoué dans l'ordre d'arrivée. Watermarks, fenêtres et changements ont été comparés au vrai Flink 2.4. L'écriture dans Kafka suit le sujet, sans comparaison.
- **Snowflake et Databricks** : simulés. `STREAM`, `TASK`, `MERGE`, `COPY INTO`, `TRY_CAST` et `DYNAMIC TABLE` sont traduits vers SQLite.
- **Deep Learning et statistiques** : réels. scikit-learn, pandas, imbalanced-learn et SciPy tournent dans le navigateur. Les graphiques se tracent dans ton notebook.
- **R** : réel, avec webR. Les verbes dplyr et purrr du cours sont reproduits, le tidyverse complet n’est pas livré.
- **Hadoop** : simulé. Un petit moteur MapReduce en Python applique les règles du TP : texte entre le map et le reduce, tri, combiner, partition par `crc32`.
- **MongoDB** : simulé. Les requêtes et les pipelines sont vraiment calculés, par la bibliothèque mingo. La validation, les index et `explain` sont imités.
- **Graphes** (Lab 4 de LLM) : rdflib et SPARQL sont réels, dans le navigateur.
- **Kafka** (TP Kafka) : simulé. Clés, partitions, offsets, commits et pannes suivent les règles de confluent-kafka. Il n'y a pas de serveur. SQLite est réel.
- **Kafka, MinIO et graphiques** (TP Lac et Dataviz) : simulés, avec les mêmes noms de fonctions que les vraies bibliothèques.
- **Données** : créées pour le site, avec les colonnes des TP, sauf quand la page du TD indique les données de l’énoncé.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `frontend/` | Site : React, TypeScript, Vite, CodeMirror |
| `backend/` | API facultative (FastAPI) qui sauvegarde la progression |
| `content/` | Cours, TD et quiz en YAML, validés à la compilation |
| `docs/` | [Inventaire](docs/inventaire.md), [plan](docs/plan.md), [Docker](docs/docker.md) |

Vérifier : `npm run verifier` (types, contenu, exécution de chaque solution), `npm run e2e` (parcours dans un navigateur). Pour contribuer : [CONTRIBUTING.md](CONTRIBUTING.md). Historique : [CHANGELOG.md](CHANGELOG.md).

Les supports et corrigés des professeurs ne sont pas dans ce dépôt.
