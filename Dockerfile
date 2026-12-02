FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ARG VITE_SUBGRAFT_BACKEND_NAME
ARG VITE_SUBGRAFT_BACKEND_URL
RUN pnpm build && pnpm prune --prod

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/public/defaults ./public/defaults
COPY --from=build --chown=node:node /app/src/server ./src/server
COPY --from=build --chown=node:node /app/src/shared ./src/shared
RUN mkdir -p /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3210 SUBGRAFT_SQLITE_PATH=/data/subgraft.sqlite
VOLUME ["/data"]
EXPOSE 3210
CMD ["node", "src/server/server.mjs"]
