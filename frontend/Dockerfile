# syntax=docker/dockerfile:1
# Contexte de construction : la racine du dépôt, car le site lit content/.
# Voir compose.yaml à la racine.

# Node 22 : le projet demande Node >= 20.19 (voir frontend/package.json).
# Image Debian plutôt qu'Alpine : les binaires natifs de Vite/Rolldown
# et les moteurs copiés (Pyodide, sql.js) y fonctionnent sans souci.
FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV npm_config_update_notifier=false

# Dépendances seules : cette couche est réutilisée tant que les
# package.json et package-lock.json ne changent pas.
FROM base AS deps
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
RUN --mount=type=cache,target=/root/.npm npm ci

# Développement : le code est monté en volume par compose.yaml,
# donc les modifications sont vues sans reconstruire l'image.
FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev:serveur", "-w", "frontend", "--", "--host", "0.0.0.0", "--port", "5173"]

# Construction du site statique dans frontend/dist/.
# VITE_API=1 : le site utilise l'API de progression (voir
# frontend/src/etat/api.ts), servie par le service api de compose.yaml.
FROM deps AS build
COPY . .
ARG VITE_API=1
ENV VITE_API=$VITE_API
RUN --mount=type=cache,target=/app/node_modules/.cache/paquets-python npm run build

# Production : Nginx sert le site et transmet /api/ au backend.
FROM nginx:1.27-alpine AS prod
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
