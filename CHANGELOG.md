# Versions

## En préparation

- Thème : refonte visuelle « console technique » — grille d'ingénieur discrète en fond, filet et repère orange sur la barre, accent sous les titres, repères d'angle sur les panneaux, sommaire des cours numéroté, métadonnées en monospace. Lisibilité et structure inchangées.
- Jeux : deux nouveaux modes en plus du Défi éclair — « Ligne manquante » (retrouver une ligne de code cachée parmi quatre du même langage) et « Associe » (relier chaque terme à son explication, depuis les flashcards). « Jeux » est désormais un lien direct dans la barre de navigation.
- Son : un bref clic de navigation, synthétisé par le navigateur (sans fichier ni voix). Activé par défaut, coupable dans Réglages.

## v0.6.0, 26 décembre 2026

- R : « R, tidyverse et statistique descriptive » devient une matière à part entière, séparée de l'Analyse de données (cours, quiz et TP noté des chauves-souris).
- Analyse : schémas des architectures Kappa et Medallion (Bronze, Silver, Gold), par ChatGPT.
- Qualité : liens « revoir » des TD réparés et protégés par un test ; couverture du comparateur de résultats SQL.
- Analyse : TP Data Visualisation (6 ateliers) et TP Lac de données (5 ateliers), avec Kafka, MinIO et les graphiques simulés.
- Analyse : TP SmartTraffic (6 ateliers) et fiche de synthèse de tout le cours. Tous les TP d'Analyse sont couverts.
- Analyse : schéma de l'architecture Lambda, par ChatGPT.
- TDM : cours Hadoop (11 parties) et TP Hadoop (49 questions, 8 ateliers).
- TDM : cours Kafka (10 parties) et TP Kafka (29 questions, 7 ateliers), avec partitions, offsets, commits et pannes simulés.
- TDM : cours DataFrames et Spark SQL (13 parties) et TP Spark DataFrames (35 questions, 10 exercices, 8 ateliers). Les résultats ont été comparés au vrai Spark 4.3.
- TDM : cours Flink (11 parties) et TP Flink (30 questions, 8 ateliers). Fenêtres et changements comparés au vrai Flink 2.4.
- Deep Learning : exercices RNN et LSTM du chapitre 11 (15 questions, 7 ateliers), comparés au vrai Keras 3.16.
- TDM : partie MongoDB du TP1 (31 questions, 3 ateliers). Elle avait été oubliée.
- Deep Learning : 12 questions des notebooks synthétiques, avec des chiffres mesurés, à la fin du TP5 et du TP6.
- LLM : cours et quiz des sessions 1 à 5, par Lucia.
- LLM : Lab 1, recherche TF-IDF et prompt ancré (18 questions, 4 ateliers).
- LLM : Lab 2, découpage, recall@k, MRR et re-ranking (18 questions, 6 ateliers).
- LLM : Lab 3, BM25, RRF, filtres, SQL et routage (18 questions, 5 ateliers).
- LLM : Lab 4, triplets, SPARQL et contrôle d'un graphe (18 questions, 5 ateliers). rdflib tourne vraiment dans le navigateur.
- LLM : entraînement au TP final KG-RAG (18 questions, 6 ateliers). Ce n'est pas un corrigé du rendu noté.
- CTAQ : 4 cours Alloy et leurs quiz (lot 12, par Lucia), fusionnés.
- Jeux : « Défi éclair », un sprint de 10 questions « prédis la sortie » tirées des ateliers (par matière ou toutes), chronométré, avec série et score. Moteur pur et testé (src/moteurs/jeux.ts), page dans le menu Outils.
- LLM : ajouter la Démonstration 3 « un seul moteur ne suffit pas » (3 échecs du dense : identifiant exact → BM25, document périmé → filtre de métadonnées, réponse écrite nulle part → SQL ; 6 questions, 3 ateliers).
- TDM : ajouter la Q40 du TP Spark RDD (la cellule de bilan), qui complète le TP (Q1 à Q42).
- CTAQ : TD4 minibuild en Alloy, comportement (12 questions, 4 ateliers Python : opérateurs temporels, action publish garde/effet/frame, invariant de sûreté, exposition supply-chain). Les 4 TD de CTAQ sont désormais couverts.
- CTAQ : TD3 minibuild en Alloy, structure (15 questions, 4 ateliers Python modélisant la sémantique relationnelle : jointure, transposée, fermeture ^/*, resolve, acyclique, conflit).
- CTAQ : TD2 minibuild en TDD (21 questions, 4 ateliers Python : Gav, parser, registre non-republication, fermeture transitive sûre aux cycles).
- CTAQ : TD1 nextVersion, conception de tests boîte noire (17 questions, 4 ateliers : all-pairs, classes, limites, tables de décision).
- SSI : TD dépassement de tampon, pédagogique, sans shellcode ni générateur d'attaque (15 questions, 4 ateliers qui modélisent la pile en Python).
- CTAQ : quatre cours de tests et leurs quiz, par Lucia.
- Couverture des TD, question par question : `docs/couverture.md`.
- Correction : les notes des TD n'affichent plus de `**` ni d'accents graves.

## v0.5.0, 25 décembre 2026

Première version pour réviser. Deep Learning est complet, Analyse et TDM sont bien avancés.

**Contenu**

| Matière | Cours | Quiz | TD | Ateliers de code |
| --- | --- | --- | --- | --- |
| Analyse de données | 6 | 6 | Snowflake, CinéData, TP noté de R | 20 |
| TDM | Spark RDD, MongoDB | 6 | SQL, Spark RDD, MongoDB TP1 et TP2 | 27 |
| Deep Learning | 11 | 11 | TP1 à TP6, TD7, TD8, TP sentiment | 44 |
| Recherche et développement 2 | 1 | 1 | Statistiques du projet | 4 |
| SSI | 3 | 3 | À venir | À venir |

**Fonctions**

- Atelier à six niveaux : comprendre, prédire, ordonner, compléter, écrire, refaire.
- Code exécuté et corrigé dans le navigateur : Python, scikit-learn, SQL, R. MongoDB et Spark sont simulés, et le site le dit.
- Messages d'erreur précis, indices, mode papier, cartes, carnet d'erreurs, examen blanc.
- Progression sauvegardée dans le navigateur, et sur le disque avec Docker.

**Ce qui manque encore**

- Analyse : TP Dataviz, lac de données et SmartTraffic. Leurs cours et quiz sont déjà là.
- TDM : TP Hadoop, Spark DataFrames, Kafka et Flink, et les cours associés. Leurs quiz sont déjà là.
- Deep Learning : ateliers RNN et LSTM avec Keras.
- SSI, LLM et CTAQ : prévus après le 5 janvier.
