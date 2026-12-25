# Architecture et plan

## Architecture

- **frontend/** : React, TypeScript, Vite. Site sans compte, qui fonctionne aussi sans API.
- **backend/** : API FastAPI facultative, sauvegarde la progression dans un fichier.
- **Contenu** : `content/<matiere>/` en YAML (textes en Markdown), validé par schéma à la compilation. Chaque question porte sa source (fichier, page, numéro) et son étiquette : corrigé du professeur, correction générée, entraînement créé ou complément hors cours.
- **Atelier** : un moteur unique pour les six niveaux, réutilisé par tous les TD.
- **Exécution** : Pyodide, sql.js et webR dans des Web Workers. Un délai dépassé arrête le worker, jamais la page.
- **Outils non exécutables** (MongoDB, Kafka, Flink, Snowflake, Keras, Java, Alloy, OpenSSL) : simulation ou résultat enregistré, étiqueté, avec la vraie commande.
- **Spark RDD** : simulé par un mini-moteur Python, comparé dans les tests aux exemples du cours.
- **Progression** : IndexedDB, avec export et import. Cours, TD et écriture de code sont suivis séparément.
- **Dates** : un seul fichier de configuration.

## Livraison

1. **v0.1** : socle, design choisi, atelier de code, TP1 SQL, chapitre Spark RDD, 20 questions de Révision.
2. **v0.2** : reste de TDM, dont les six TP retrouvés.
3. **v0.3** : Analyse, partie Saadaoui.
4. **v0.4** : Deep Learning.
5. **v0.5** : Analyse en R.
6. **v0.6 à v0.8** : SSI, LLM, CTAQ, après le 05/01.
7. **v1.0** : finitions du dépôt, soit description et sujets GitHub, journal des versions, releases publiées, qualité de code (lint, formatage, couverture).

Compilation et tests automatiques à chaque push dès la v0.1. Aucune mise en ligne sans accord.
