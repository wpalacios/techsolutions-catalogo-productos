# syntax=docker/dockerfile:1
# Imagen de la API (NestJS + Prisma). Contexto de build: ./api

# ---- build: instala todo (npm ci), genera el cliente de Prisma y compila ----
FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./
# El postinstall ejecuta "prisma generate": necesita el esquema antes de instalar
COPY prisma ./prisma
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npx nest build \
 && npm prune --omit=dev \
 # prune retira el CLI de Prisma (devDependency); se reinstala la MISMA version del lockfile solo para "migrate deploy"
 && PRISMA_VERSION="$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version")" \
 && npm install --no-save --no-audit --no-fund --ignore-scripts "prisma@${PRISMA_VERSION}" \
 && npx prisma generate

# ---- runtime: solo dist, node_modules de produccion + CLI de Prisma ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:${API_PORT:-3000}/health" >/dev/null || exit 1
# Aplica las migraciones pendientes (idempotente) y arranca la API
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && exec node dist/main.js"]
