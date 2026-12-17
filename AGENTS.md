# AGENTS.md

Guidance for coding agents working on SubGraft.

## Overview

SubGraft is a local-first proxy config studio (Vue 3) and publishing backend (Node.js / Vercel / Cloudflare Workers) supporting 6 UI clients (`clash`, `singbox` + `singbox-lx` variant, `xray`, `loon`, `quantumultx`, `shadowrocket`). Compilation, validation, section previews, and reverse-sync run locally in the browser via `src/shared/`. The backend handles upstream subscription fetching & Sub-Store parsing (`/api/source`, `/api/parse-nodes`), allowlisted GitHub ruleset browsing (`/api/rules`), encrypted publication management (`/api/publish*`, `/api/storage/test`, `/api/health`, `/api/cleanup`), and `/s/<token>` serving.

- **Stack**: Plain ESM (`"type": "module"`), Node.js `>=24.11.0`, `pnpm@11.25.0`, Vue 3.5 `<script setup>`, Vite 6, Tailwind CSS v4, runtime deps `postgres` and `yaml` only. No TypeScript or linter config; tests use `node:test` (+ `playwright-core` for browser tests).
- **i18n**: Bilingual `zh-CN` (default) and `en` across UI (`src/shared/i18n.js`, `src/composables/use-i18n.js`) and server payloads (`src/server/i18n.mjs`).

## Commands

```bash
pnpm install --frozen-lockfile   # Install dependencies
pnpm dev                         # API (:3211) + Vite (:3210)
pnpm build                       # Build frontend to dist/
pnpm start                       # Full server (API + dist/) on 127.0.0.1:3210
pnpm start:backend               # API-only server on 127.0.0.1:3210
pnpm test                        # Run unit/integration tests (tests/*.test.mjs)
pnpm test:browser                # Run Playwright browser tests (tests/browser/*.test.mjs)
pnpm presets                     # Regenerate public/presets/*.json
pnpm stage:deploy                # Stage split deploy targets into .runtime/deploy-stage
```

Never commit `dist/`, `.runtime/`, `.pnpm-store/`, `.vercel/`, `.wrangler/`, `node_modules/`, `.env`, or `.dev.vars`.

## Layout

- `src/views/`, `src/components/{ui,subgraft,layout,modals}/`, `src/composables/` (`use-*.js`), `src/styles/` (Tailwind v4 tokens & light/dark themes)
- `src/stores/subgraft/` — per-instance `reactive()` store via `createSubGraftStore()` (no module-level mutable workspace state)
- `src/utils/` — pure helpers with zero Vue dependency (directly testable in Node)
- `src/shared/` — isomorphic browser + server/worker code (**zero `node:*` imports**):
  - `model/`, `compiler/`, `xray.js`, `section-meta.js`, `i18n.js`, `ip-policy.js` — shared by browser and backend
  - `config-schema.js`, `schemas/`, `section-sync/` — **browser & tests ONLY**
- `src/server/` — runtime-agnostic `handler.mjs`, `publications.mjs`, `subscriptions.mjs`, `repositories.mjs`, `upstream*.mjs`, `s3-sign.mjs`, `worker-core.mjs`, `server.mjs` (full), `api-server.mjs` (API-only), `storage/` (SQLite / PostgreSQL / libSQL / Neon HTTP / D1 / S3), and pinned Sub-Store bundle `vendor/proxy-utils.esm.mjs`
- `src/defaults/` (base client templates), `public/presets/` (prebuilt presets), `src/scripts/` (`dev`, `generate-presets`, `prepare-worker`, `stage-deploy-targets`)
- Deploy entrypoints: `workers.js`, `workers.backend.js`, `wrangler*.toml`, `vercel.mjs`, `api/subgraft.mjs`, `Dockerfile`, `deploy/docker/Dockerfile.backend`, `deploy/*.sql`

## Conventions & Invariants

- **Imports**: Vue SFCs and `src/main.js` use `@/` (`src/`). Pure `.js`/`.mjs` modules (`stores`, `utils`, `shared`, `server`) MUST keep relative ESM imports so `node --test` runs natively.
- **Bundle isolation**: Server, compiler, Vercel, and Workers MUST import section metadata from `src/shared/section-meta.js` and NEVER import `config-schema.js`, `schemas/*`, or `section-sync*`. `src/shared/*` MUST stay free of `node:*` imports.
- **UI & CSP**: Use Vue 3 SFCs + Tailwind v4 semantic tokens (`src/styles/tokens.css`). Never use `v-html` or inject `<style>` tags; reserve `:style` for runtime measurements (`style-src 'self'; style-src-attr 'unsafe-inline'`). Use `store.save()` for discrete edits and `store.saveTyping()` for text input. Route validation jumps via `errorDetails[].section`.
- **Clients & compiler**:
  - Validate dynamic client keys with `Object.hasOwn(CLIENTS, client)` (7 keys: 6 `UI_CLIENTS` + `singbox-lx`).
  - When changing client fields or sections, keep `model/`, `section-meta.js`, `config-schema.js`, `schemas/`, `compiler/` (or `xray.js`), `section-sync/`, and `views/config/` in sync.
  - `singbox` / `singbox-lx` target **1.15**: no `stack` on TUN inbounds, no removed `block`/`dns` outbound types (use route `action: "reject"`), preserve `sniff`/`resolve` anchors.
  - Remote-subscription clients (`clash`, `loon`, `quantumultx` when `!inlineNodes`) publish static remote-link artifacts; inline-node clients (`singbox*`, `xray`, `shadowrocket` unless `excludeSubscriptionNodes`, or `inlineNodes: true`) compile with upstream snapshots and revision checks (`expectedRevision`).
  - Disabled items stay in state via `entryEnabled` / `activeClientConfig()` and render commented in previews.
- **Security & privacy**:
  - Keep all credential redaction centralized in `src/shared/model/secrets.js` (`stripSecrets`, `publicTemplate`); update it and tests whenever adding sensitive fields.
  - Preserve CORS / same-origin checks (`SUBGRAFT_ALLOWED_ORIGINS`), `application/json` enforcement, 12 MB payload cap, SSRF public-URL/DNS checks (`upstream*.mjs`), allowlisted `REPOS` + path-traversal guards (`validateRuleSourceUrl`, `listRepository`), server-side artifact validation, and `__proto__`/`prototype`/`constructor` guards in `deepMerge()` and `setPath()`.
  - Optional rate-limit/Turnstile module (`deploy/private-protection/`) is excluded from default builds, Docker images, and deploy branches.

## Verification

Run `pnpm test` after changes; also run `pnpm build` after frontend, CSS, or Vite changes, and `pnpm test:browser` for UI workflow changes when a browser binary is available.
