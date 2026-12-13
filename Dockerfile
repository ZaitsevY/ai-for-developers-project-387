# syntax=docker/dockerfile:1

# --- Build stage: install workspace, generate the contract/SDK and build both apps.
FROM node:26.14.0-bookworm-slim AS build

WORKDIR /app

RUN npm install --global pnpm@12.26.0 \
  && npm cache clean --force

# Copy manifests first so dependency installation is cached independently of the source.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/api-spec/package.json packages/api-spec/
COPY packages/api-client/package.json packages/api-client/

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm codegen \
  && pnpm build \
  && pnpm --filter @booking/api deploy --prod /prod/api

# --- Runtime stage: only the deployed API package, the built SPA and a data volume.
FROM node:26.14.0-bookworm-slim AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data \
    WEB_DIST_DIR=/app/web \
    LOG_LEVEL=info

WORKDIR /app

COPY --from=build --chown=node:node /prod/api ./api
COPY --from=build --chown=node:node /app/apps/web/dist ./web

RUN mkdir -p /app/data && chown -R node:node /app/data

USER 1000:1000

# EXPOSE documents the default PORT only; the server always binds to $PORT.
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "api/dist/server.js"]
