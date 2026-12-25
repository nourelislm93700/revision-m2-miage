# Lancer le projet avec Docker

Il faut seulement Docker Desktop. Aucun Node, aucun Python à installer.

## Utiliser le site

Dans le dossier du projet :

```powershell
docker compose up --build -d
```

Puis ouvrir <http://localhost:8080>. La première construction prend quelques minutes.

- Mettre à jour : `git pull`, puis la même commande.
- Arrêter : `docker compose down`. La progression est gardée.
- Tout effacer, progression comprise : `docker compose down -v`.
- Port 8080 déjà pris : `$env:PORT=8090; docker compose up -d`, puis <http://localhost:8090>.

Deux services tournent : `site` (Nginx) et `api` (FastAPI). L'API enregistre la progression dans le volume `progression`. Elle n'est joignable qu'à travers le site, sur cet ordinateur.

## Modifier le code

```powershell
docker compose --profile dev up --build dev
```

Puis ouvrir <http://localhost:5173>. Chaque modification recharge la page, y compris depuis Windows.

## Vérifier

```powershell
docker compose run --rm verifier
```

## Ce qui n'entre jamais dans une image

`cours/`, les PDF, les archives et les secrets sont exclus par `.dockerignore`.
