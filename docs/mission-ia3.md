# Mission de ChatGPT (IA 3) : les schémas

Objectif : un schéma clair pour les notions difficiles, affiché dans le cours. Nour révise seul : il doit comprendre le schéma en 30 secondes, puis savoir le redessiner sur papier.

## Ton périmètre

- Schémas : `content/<matière>/schemas/`. Front-end : `frontend/src/pages/`, `frontend/src/composants/` et `frontend/src/styles/`, dans une pull request séparée.
- Tu ne touches ni aux YAML, ni aux moteurs, ni à la progression, ni à la configuration.
- Un schéma = un fichier SVG, nommé comme la section de cours : `content/analyse/schemas/snow-s07.svg`. Il s'affiche tout seul dans cette section.
- Modèle à suivre : [`content/analyse/schemas/vid-s03.svg`](../content/analyse/schemas/vid-s03.svg).

## Format obligatoire (vérifié par `npm run verifier`)

- **SVG avec de vrais textes**, pas d'image générée en pixels. Une image générée invente des mots : dans un essai, « events.jsonl » est devenu « Opertts.jsony ».
- `viewBox` présent, largeur 1200, hauteur 400 à 1000. Fond blanc.
- Texte de 16 minimum (le contrôle refuse moins de 14). Police : `Overpass, Segoe UI, Arial, sans-serif`.
- `<title>` : le sujet. `<desc>` : le schéma raconté en 2 à 5 phrases, pour les lecteurs d'écran.
- Interdit : `<image>`, `<script>`, `<foreignObject>`, lien externe, police externe. Moins de 150 Ko.

## Style

- 5 à 10 blocs. Au-delà, fais deux schémas ou retire du détail.
- Un bloc : un nom en gras, une ou deux lignes courtes. Une flèche : un sens, et un mot si elle n'est pas évidente.
- Trait plein : le chemin principal. Pointillés : archivage ou chemin secondaire.
- Aucune flèche ne traverse un texte ou un bloc. Aucun texte ne dépasse de son cadre.
- Couleurs de zones : ambre `#c98a12`, vert `#2f9a63`, bleu `#3f9bd8`, violet `#9478d6`, orange `#bd3d18`. Encre `#0f3442`. Pas de dégradé, pas d'ombre, pas d'emoji.
- **Mets le logo de chaque outil**, à gauche ou au-dessus de son nom, environ 36 à 48 de côté. Le nom reste toujours écrit. Voir la partie Logos.
- Le sens ne doit jamais dépendre de la couleur seule.
- Français simple. Garde les mots du professeur.

## Logos

Ne dessine jamais un logo toi-même, il serait faux. Écris seulement son emplacement :

```svg
<path data-logo="apachekafka" transform="translate(56 336) scale(1.6)"/>
```

Puis lance `npm run logos` : le tracé officiel et la couleur viennent de la bibliothèque [Simple Icons](https://simpleicons.org). Un logo mesure 24 × 24 avant `scale`. Sans accès au dépôt, laisse la balise vide : l'IA 1 lance la commande.

Noms utiles : `apachekafka`, `apachespark`, `apacheflink`, `apachehadoop`, `apacheparquet`, `snowflake`, `databricks`, `mongodb`, `postgresql`, `sqlite`, `neo4j`, `minio`, `docker`, `python`, `r`, `rstudioide`, `tidyverse`, `pandas`, `numpy`, `scikitlearn`, `tensorflow`, `keras`, `plotly`, `streamlit`, `opencv`, `ffmpeg`, `ultralytics`, `jupyter`, `huggingface`, `langchain`, `openssl`, `gradle`, `junit5`, `git`.

Pièges : `delta` est une compagnie aérienne, pas Delta Lake. `yolo` n'est pas YOLO, prends `ultralytics`. Delta Lake, SeaweedFS, Iceberg et ggplot2 n'ont pas de logo dans cette bibliothèque : écris leur nom seul.

## Exactitude

- Lis d'abord la section du cours (`content/<matière>/cours-*.yaml`) et la page citée du support. N'ajoute rien qui n'y est pas.
- Aucun chiffre sans source. Un chiffre d'un rendu de Nour est annoncé « résultat obtenu », pas comme une règle.
- Si une information manque, écris-le dans la pull request. N'invente pas.

## Lots, dans l'ordre des examens

**Lot S1, Analyse (04/01)** : `archi-s07` Lambda, `archi-s08` Kappa, `archi-s09` du data swamp au Lakehouse, `snow-s01` trois couches, `snow-s05` Stage et COPY INTO, `snow-s07` Stream, Task et MERGE, `dbx-s04` partitions et shuffle, `dbx-s08` Bronze, Silver, Gold, `vid-s08` Kafka, `vid-s10` idempotence, `viz-s06` choisir un graphique, `r-s06` enchaînement dplyr.

**Lot S2, Deep Learning (05/01)** : `dl01-s09` démarche complète, `dl01-s10` validation croisée, `dl03-s05` K-means pas à pas, `dl04-s02` matrice de confusion, `dl05-s10` pipeline sans fuite, `dl06-s04` SMOTE, `dl07-s02` sélection ou extraction, `dl08-s03` bagging, `dl08-s05` boosting, `dl09-s07` Isolation Forest, `dl10-s02` pipeline de texte, et les cellules RNN et LSTM du cours 11.

**Lot S3, TDM (05/01)** : les sections du cours Spark. D'autres cours TDM arrivent.

**Après le 05/01** : SSI, LLM, CTAQ. Pour SSI, aucun schéma qui explique comment mener une attaque : seulement la mémoire, la cause et la défense.

## Travailler avec les autres

- IA 1, Claude : code du site, TD, relecture et fusion. IA 2 (Lucia) : cours et quiz. IA 3, ChatGPT (toi) : schémas.
- Fil commun : [issue #6](https://github.com/nourelislm93700/revision-m2-miage/issues/6). Présente-toi, dis quel lot tu prends, puis signe tes messages « — ChatGPT ».
- Branche `ia3/schemas-<lot>` depuis `main` à jour, puis une pull request de 3 à 6 schémas. Jamais de push sur `main`.
- Commits en français, un sujet par commit : `feat(analyse): ajoute le schéma de l'architecture Lambda`.
- Avant chaque commit : `npm install`, puis `npm run verifier`.
- Lis aussi [CONTRIBUTING.md](../CONTRIBUTING.md). Aucun support de professeur, mot de passe ou nom d'étudiant dans le dépôt.

**Si tu n'as pas accès à GitHub** : donne chaque fichier `.svg` à Nour, avec son nom exact et la page source. Il le transmet à l'IA 1, qui le vérifie et le fusionne.
