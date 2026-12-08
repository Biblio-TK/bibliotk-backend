# =============================================================================
# Dockerfile Multi-Stage - Backend NestJS (Biblio-TK)
# Stages:
#   - development : Watch mode para docker-compose de desarrollo
#   - builder     : Compila TypeScript a dist/
#   - production  : Imagen slim con dependencias prod y usuario no-root (node)
# =============================================================================

FROM node:22-alpine AS base
WORKDIR /app

# -----------------------------------------------------------------------------
# Etapa 1: Desarrollo (docker-compose.yml -> target: development)
# -----------------------------------------------------------------------------
FROM base AS development

COPY package*.json ./
RUN npm ci

COPY . .

EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# -----------------------------------------------------------------------------
# Etapa 2: Compilación de producción
# -----------------------------------------------------------------------------
FROM base AS builder

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# -----------------------------------------------------------------------------
# Etapa 3: Imagen final de producción (slim, no-root, healthcheck)
# -----------------------------------------------------------------------------
FROM node:22-alpine AS production
WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/public ./public

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main"]
