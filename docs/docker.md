# Lancer le projet avec Docker

Rien à installer sur l'ordinateur à part Docker Desktop.
Aucun Node, aucun Python, aucun `npm install` local.

## Développement

```powershell
docker compose up --build
```

Puis ouvrir <http://localhost:5173>.

Deux services démarrent : `site` (Vite, port 5173) et `api`
(FastAPI, port 8000, santé sur <http://localhost:8000/api/sante>).
Le code du dossier est monté dans les conteneurs : chaque
modification recharge la page, y compris depuis Windows. Les
dépendances restent celles des images Linux, dans des volumes
séparés. La progression enregistrée par l'API vit dans le volume
Docker `progression` : elle survit aux redémarrages.

Arrêter : `Ctrl+C`, puis `docker compose down`.
Tout effacer, progression comprise : `docker compose down -v`.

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
l'image avec `VITE_API=1`, puis servi par Nginx, qui transmet
`/api/` au service `api`.

## Ce qui n'entre jamais dans une image

`cours/`, les PDF, les archives et les secrets sont exclus par
`.dockerignore` : les supports des professeurs restent sur
l'ordinateur, jamais dans le dépôt ni dans une image.
