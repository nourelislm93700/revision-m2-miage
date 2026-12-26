## v0.6.0 — 26 décembre 2026

Révision prête pour toute la phase d'examens. Depuis la v0.5.0 :

**Matières complétées**
- **CTAQ** : les 4 TD (nextVersion boîte noire, minibuild TDD, Alloy structure, Alloy comportement) — 65 questions, 16 ateliers Python.
- **LLM** : Labs 1 à 4, entraînement KG-RAG et Démonstration 3 — rdflib tourne vraiment dans le navigateur.
- **TDM** : cours + TP Hadoop, Kafka, Spark DataFrames, Flink, partie MongoDB du TP1, et Q40 du TP Spark RDD (TP complet).
- **Deep Learning** : RNN/LSTM du chapitre 11 + questions mesurées des notebooks TP5/TP6.
- **SSI** : TD dépassement de tampon, pédagogique (pile modélisée en Python, sans shellcode).
- **Analyse** : tous les TP couverts + 4 schémas d'architecture (Lambda, Kappa, Medallion, vidéo).
- **R** : nouveau module séparé de l'Analyse de Sonia (cours, quiz, TP noté).

**Nouveautés transverses**
- **Jeu « Défi éclair »** (menu Outils) : sprint de 10 questions tirées des ateliers, chronométré, score et série.
- Liens « revoir » réparés et protégés par un test automatique ; couverture renforcée.

> Le seul contrôle rouge est Sonar : point chaud `eval`/`new Function` du moteur Mongo, qui exécute le code de l'étudiant dans un worker isolé (comme pyodide/sql.js). À marquer « Safe » dans SonarCloud, ce n'est pas un bug.
