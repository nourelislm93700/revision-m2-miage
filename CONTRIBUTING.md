# Travailler sur ce dépôt

Ce guide s'adresse à toute personne ou IA qui contribue. À lire en entier avant de commencer.

## Qui fait quoi

| | IA 1 (Claude) | IA 2 |
| --- | --- | --- |
| Code du site (`frontend/`, `backend/`, Docker, configuration) | Oui | Non |
| `content/tdm/td-*.yaml`, `cours-*.yaml` | Oui | Non |
| `content/tdm/quiz-cm*.yaml` | Non | Oui |
| `content/analyse/`, `content/dl/` | Non | Oui |
| Branche | `main` | `ia2/...` puis pull request |

La mission de l'IA 2 est dans [docs/mission-ia2.md](docs/mission-ia2.md), le plan général dans [docs/plan.md](docs/plan.md).

Une troisième IA fait les schémas, seulement dans `content/<matière>/schemas/`. Sa mission : [docs/mission-ia3.md](docs/mission-ia3.md).

## Commits

- Une petite partie **qui fonctionne** par commit : un quiz, un cours, un TD. Un seul sujet.
- Avant chaque commit : `npm run verifier`, puis relecture de `git diff --staged`.
- Messages en français, format Conventional Commits, à l'impératif présent :
  - `feat(analyse): ajoute le quiz sur les architectures`
  - `fix(dl): corrige la page citée du chapitre 6`
- Jamais de code cassé, de commit vide ni de gros commit fourre-tout.
- Pousser après chaque commit.

## Branches et pull requests (IA 2)

1. Partir de `main` à jour : `git switch main && git pull && git switch -c ia2/analyse-architectures`.
2. Une branche par fichier ou par petit lot. Pas de push sur `main`, pas de `--force` sur une branche partagée.
3. Ouvrir une pull request : ce qui est couvert, ce qui manque, les pages illisibles.
4. L'IA 1 vérifie les réponses et les pages avant de fusionner.

## Ce qui n'entre jamais dans le dépôt

- Supports et corrigés des professeurs (PDF, notebooks, archives). Ils vont dans `cours/`, ignoré par Git.
- Mots de passe, jetons, adresses de serveurs, liens de téléchargement protégés. Certaines consignes de cours en contiennent.
- Noms, numéros étudiants, rendus personnels.

## Règles de contenu

- Les fichiers de cours sont la source principale. Citer le fichier, la page et la question.
- Garder le vocabulaire et les notations des professeurs. Reformuler, ne pas recopier de longs passages.
- N'inventer ni énoncé, ni corrigé, ni annale. Signaler ce qui manque.
- Étiquette obligatoire : `Corrigé du professeur`, `Correction générée`, `Entraînement créé` ou `Complément hors cours`.
- Une simulation est toujours annoncée comme une simulation.
- Français simple, phrases courtes, tutoiement, sans émoji.

## Thème visuel : « Réseau »

Le site ressemble à un plan de lignes. Chaque matière a sa couleur, chaque niveau d'un atelier est une station.

- Police de texte : Overpass. Police de code : JetBrains Mono.
- Encre `#0f3442`, fond `#e6ecee`, cartes blanches. Mode sombre prévu.
- Couleurs des matières : Analyse bleu, TDM orange, Deep Learning jaune, SSI rose, LLM vert, CTAQ violet.
- Pas de dégradé, pas de cartes toutes identiques, pas d'icône décorative.

Le contenu YAML ne contient ni couleur ni mise en page : le site s'en charge.
