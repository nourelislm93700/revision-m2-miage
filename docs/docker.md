# Lancer le projet avec Docker

Rien à installer sur l'ordinateur à part Docker Desktop.
Aucun Node, aucun `npm install` local.

## Développement

```powershell
docker compose up --build
```

Puis ouvrir <http://localhost:5173>.

Le code du dossier est monté dans le conteneur : chaque modification
recharge la page, y compris depuis Windows. Les dépendances restent
celles de l'image Linux, dans un volume séparé.

Arrêter : `Ctrl+C`, puis `docker compose down`.

## Vérifier (types et tests)

```powershell
docker compose run --rm verifier
```

C'est le même `npm run verifier` qu'en local, dans le conteneur.

## Production

```powershell
docker compose --profile prod up --build prod
```

Puis ouvrir <http://localhost:8080>. Le site est construit dans
l'image, puis servi par Nginx.

## Ce qui n'entre jamais dans l'image

`cours/`, les PDF, les archives et les secrets sont exclus par
`.dockerignore` : les supports des professeurs restent sur
l'ordinateur, jamais dans le dépôt ni dans une image.
