# syntax=docker/dockerfile:1

# Node 22 : le projet demande Node >= 20.19 (voir package.json).
# Image Debian plutôt qu'Alpine : les binaires natifs de Vite/Rolldown
# et les moteurs copiés (Pyodide, sql.js) y fonctionnent sans souci.
FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV npm_config_update_notifier=false

# Dépendances seules : cette couche est réutilisée tant que
# package.json et package-lock.json ne changent pas.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

# Développement : le code est monté en volume par compose.yaml,
# donc les modifications sont vues sans reconstruire l'image.
FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

# Construction du site statique dans dist/.
FROM deps AS build
COPY . .
RUN npm run build

# Production : Nginx sert dist/, rien d'autre.
FROM nginx:1.27-alpine AS prod
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
