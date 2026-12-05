FROM node:24-alpine AS deps-prod
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:24-alpine AS backend-src
WORKDIR /app
COPY src/server ./src/server
RUN rm -f src/server/presets.mjs src/server/worker-core.mjs src/server/server.mjs src/server/csp.mjs

FROM node:24-alpine AS backend
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --from=deps-prod --chown=node:node /app/node_modules ./node_modules
COPY --from=backend-src --chown=node:node /app/src/server ./src/server
COPY --chown=node:node src/shared/compiler.js src/shared/model.js src/shared/section-meta.js src/shared/editor-themes.js src/shared/i18n.js src/shared/ip-policy.js src/shared/xray.js ./src/shared/
COPY --chown=node:node src/shared/compiler ./src/shared/compiler
COPY --chown=node:node src/shared/model ./src/shared/model
RUN mkdir -p /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3210 SUBGRAFT_SQLITE_PATH=/data/subgraft.sqlite SUBGRAFT_ALLOWED_ORIGINS=*
VOLUME ["/data"]
EXPOSE 3210
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3210)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server/api-server.mjs"]

FROM node:24-bookworm-slim AS build-web
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ARG VITE_SUBGRAFT_BACKEND_NAME
ARG VITE_SUBGRAFT_BACKEND_URL
ARG VITE_SUBGRAFT_FRONTEND_ONLY
ARG VITE_BASE_PATH
RUN pnpm build

FROM backend AS full
USER root
COPY --chown=node:node src/server/server.mjs src/server/csp.mjs ./src/server/
COPY --from=build-web --chown=node:node /app/dist ./dist
USER node
ENV SUBGRAFT_ALLOWED_ORIGINS=
CMD ["node", "src/server/server.mjs"]