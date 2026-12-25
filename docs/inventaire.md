# Inventaire des cours et des TD

Relevé le 25/12/2026 dans le Google Drive. Les numéros de question sont ceux des énoncés.

## 1. Analyse de données (04/01 matin)

**Cours** : Architectures_BigData_2026 (27 p.), intro-DataLake (45 p.), Cours_Databricks (42 p.), Snowflake_M2_MIAGE_2026 (34 p.), Data_Visualisation_Python (26 p.), AnalyticsVideo (30 p.) ; en R : Intro (6 p.), Intro_R_tidyverse (15 p.), R_purrr (2 p.), Rappels_StatDes_Uni_Bi (23 p.).

| TD | Questions | Code à savoir écrire | Corrigé du professeur |
| --- | --- | --- | --- |
| TP1 Lac de données | Étapes guidées, sans numéro | Producteur et consommateur Kafka, dépôt Parquet dans MinIO, agrégation pandas | Non |
| TP Snowflake | Parties A à K, Q1 à Q27 (Q25 est utilisé deux fois) | Stage, COPY INTO, CA par canal et par pays, Stream, MERGE, Task, Dynamic Table, GRANT | Non |
| TP Databricks CinéData | 6 parties, Q1 à Q19 | Lecture CSV, contrôle qualité, Silver, Gold par film et par jour | Non |
| TP Dataviz | Étapes 1 à 16 et suivantes | hist, boxplot, countplot, scatterplot, groupby, corr et heatmap | Code donné dans l'énoncé |
| TP SmartTraffic | Sections 1 à 20 | Événement JSONL, publication Kafka, Silver et Gold, idempotence | Code fourni |
| Séance 2 en R (bats.csv) | Q1 à Q15 | mutate et facteurs, table, filter, select, group_by et summarise, ggplot, cor | Oui |

Synthese_Data_Analytics est un devoir de rédaction, sans code à écrire.

## 2. TDM (05/01 matin)

**Cours** : BDA_NoSQL_CM1 (55 p.) et CM2 (55 p.), TDM_cm1 (69 p.), cm3 Hadoop (127 p.), cm4 Spark RDD (110 p.), cm5 DataFrame (57 p.), cm6 Kafka (44 p.), cm7 Flink (57 p.), document Révision (20 questions corrigées).

| TD | Questions | Code à savoir écrire | Corrigé du professeur |
| --- | --- | --- | --- |
| TP1 SQL MovieLens | Q1 à Q21 | CREATE TABLE, JOIN, COUNT et AVG, GROUP BY, HAVING, tri et LIMIT | Non |
| TP1 MongoDB Mflix | Q1 à Q31 | find et projection, imbriqués et tableaux, $jsonSchema, updateOne et $inc, $group, $unwind | Non |
| TP2 MongoDB avancé | Q1 à Q62 | Fonctions mongosh, $lookup et $unwind, génération par lots, shardCollection, explain | Non |
| TP3 Hadoop MapReduce | Q1 à Q49, 10 exercices et 1 défi | Mapper, reducer, combiner (somme, effectif), top 3, jointure côté reduce | Non |
| TP Spark RDD | Q1 à Q42, exercices 0 à 14 | flatMap, map, reduceByKey, aggregateByKey, top 3, join, moyenne mobile, index inversé | Non |
| TP Spark DataFrames | Q1 à Q35, exercices 0 à 9 | Schéma explicite, groupBy et agg, Window, join, broadcast, Spark SQL, explode | Non |
| TP Kafka | Q1.1 à Q6.3, 9 exercices | Producteur avec clé, consommateur, commit avant ou après, traitement idempotent | Non |
| TP Flink | Q1.1 à Q7.2, 12 exercices | Table Kafka, watermark, fenêtres TUMBLE, HOP et CUMULATE, sink transactionnel | Non |

**Correction du cahier des charges** : il n'annonçait aucun TP après MongoDB. Six existent. Les exercices « Entraînement créé » viendront seulement en complément.

## 3. Deep Learning (05/01 après-midi)

**Cours** : 1 Introduction (43 p.), 2 Régression (33 p.), 3 Clustering (43 p.), 3 scikit-learn (34 p.), 4 Classification (41 p.), chapitres 5 (35 p.), 6 (24 p.), 7 (26 p.), 8 (28 p.), 9 (29 p.), 10 (33 p.) et 11 RNN/LSTM (39 p.).

| TD | Questions | Code à savoir écrire | Corrigé du professeur |
| --- | --- | --- | --- |
| TP1 Régression | Polynomiale (I à V), linéaire simple (8 sections) | polyfit, train_test_split, LinearRegression, MAE, RMSE, R2, résidus | Non |
| TP2 Ridge | 4 étapes | StandardScaler sans fuite, Ridge, RidgeCV | Démonstration |
| TP3 Clustering fromages | Sections I à VI | KMeans, AgglomerativeClustering, croisement des résultats | Non |
| TP4 Classification | Questions numérotées par partie | Arbre, SVC, k-NN, GaussianNB, matrice de confusion | Démonstration |
| TP5 Préparation | Q1 à Q15 | Imputation, encodage, valeurs aberrantes, Pipeline | Démonstration |
| TP6 Balancing | Q1 à Q19 | stratify, SMOTE dans un pipeline, class_weight, PR-AUC | Démonstration |
| TD7 HAR | 2 parties, étapes 1 à 9 et suivantes | PCA, t-SNE, LDA, SelectKBest, RFE, ensembles | Non |
| TD8 Anomalies | Exercices 1 et 2, puis Q1 à Q19 | IsolationForest, OneClassSVM, conversion -1/+1, seuil et coût | Oui pour les exercices 1 et 2 |
| TP Sentiment fintech | Q1 à Q23 | Nettoyage, négation, TF-IDF, pipeline et régression logistique | Démonstration |

Le petit RNN et le LSTM Keras viendront du chapitre 11.

## 4. SSI (18/01, 10h40)

**Cours** : SSI_1_Concepts (153 p.), ssi_basic, 9 bulletins Security Week (vulnérabilités).

| TD | Questions | Code à savoir écrire | Corrigé du professeur |
| --- | --- | --- | --- |
| TD1 Linux, OpenSSL, Stunnel | 60 diapositives, sans numéro | Commandes OpenSSL et Stunnel, rôle de chaque option | Non |
| TD buffer overflow | Questions intercalées, 5 étapes | Lire le C et la pile, lire gdb, écrire la version sûre | Non |
| Sujet 2019-2020 (Linky) | 1.1 à 1.25, 2.1 à 2.8 | Réponses rédigées | Non |

## 5. Ingénierie des données LLM (18/01, 13h30)

**Cours** : sessions 1 à 5 (30, 39, 34, 32 et 34 p.), GraphDB (75 p.).

| TD | Questions | Code à savoir écrire | Corrigé du professeur |
| --- | --- | --- | --- |
| Lab 1 Recherche | 4 TODO, parties 0 à 6 | Similarité cosinus, top-k, prompt avec contexte | Non |
| Lab 2 RAG | Parties A à D | Chunking, recall@k, re-ranking | Non |
| Lab 3 Recherche hybride | Parties A à E | BM25, RRF, filtre par métadonnées, SQL | Non |
| Lab 4 Graphe | Parties A et suivantes | Triplets RDF, correspondance base vers graphe, SPARQL | Non |
| TP KG-RAG | Parties A à F | Ancrer, sélectionner, verbaliser, générer, évaluer | Non |
| Enquête criminelle | Sections 0 à 6 | Cypher : contraintes, MATCH, parcours | Non |

## 6. CTAQ (22/01, 14h)

**Cours** : tests C1 à C4 (28, 57, 68 et 55 p.), outils (57 p.), Alloy 0 à 4 (5, 28, 41, 45 et 100 p.).

| TD | Questions | Code à savoir écrire | Corrigé du professeur |
| --- | --- | --- | --- |
| TD1 nextVersion | 19 questions, parties 2 à 5 | All-Pairs, classes d'équivalence, table de décision, tests JUnit | Oui |
| TD2 minibuild | Q1 à Q42 | TDD, @ParameterizedTest, Hamcrest, bouchon, Mockito et verify | Oui |
| TD3 Alloy | 0.1 à 0.4, Q1 à Q13 | sig, fact, pred, fun, assert, check, fermeture transitive | Oui |
| TD4 Alloy temporel | 0.1, 0.2, Q1 à Q12 | var, actions, frame conditions, sûreté, vivacité | Oui |

## Fichiers manquants

- **Analyse** : support de la séance 3 (ACP), annoncée dans Intro.pdf, page 2.
- **SSI** : anciens sujets « micro-paiement » et « DVD CSS ». Seul le sujet Linky est présent.
- **Deep Learning** : creditcard.csv (TP6, TD8) et le jeu HAR (TD7). De petits jeux synthétiques étiquetés les remplaceront.
- **TDM** : MovieLens 25M et Sample Mflix, à télécharger selon l'énoncé. Le site utilisera de petits extraits adaptés.
- **Corrigés** : absents pour TDM (hors document Révision), LLM, SSI et la partie Saadaoui, sauf code fourni.

## Limites de ce relevé

- Texte extrait de tous les PDF de cours et de TD listés. Les plans et les questions ont été relevés, mais les cours ne sont pas encore lus page par page : cela se fera chapitre par chapitre.
- Schémas et captures à relire visuellement au moment de chaque chapitre.
- Repérés mais pas encore ouverts : les 10 archives « Mon rendu », les archives Alloy et TD3/TD4, td2-corrige.bundle, Installation.pdf, les Rmd du cours de R.
- Écartés comme doublons ou hors périmètre : versions « 2 par page », CTAQ C1 de 2012, règlements européens, challenge Deep Learning, autres matières.
