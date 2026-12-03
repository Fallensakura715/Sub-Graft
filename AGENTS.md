# AGENTS.md

Guidance for coding agents working on SubGraft.

## Project Overview

SubGraft is a local-first web application and Node.js / Vercel / Cloudflare Workers HTTP service that edits structured proxy configuration projects and compiles native configs for six clients: `mihomo` (YAML), `singbox` 1.15 (JSON), `loon` (CONF), `quantumultx` (CONF), `shadowrocket` (CONF), and `xray` (JSON). All editing-time compilation, validation, section previews, and reverse-sync run directly in the browser via `src/shared/` with zero network latency. The backend is slimmed to upstream subscription fetching & Sub-Store node parsing (`/api/source`, `/api/parse-nodes`), allowlisted GitHub ruleset browsing (`/api/rules`), encrypted publication & token management (`/api/publish*`, `/api/storage/test`, `/api/verify`, `/api/health`, `/api/cleanup`), static `/s/<token>` serving for remote-subscription configs, and pull-time upstream refresh + compilation for inline-node configs.

- **Stack**: Plain ES Modules (`"type": "module"`), Node.js `>=24.11.0`, `pnpm` (`pnpm@11.25.0`), Vue 3 SFC (`<script setup>`), Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `yaml`, `qrcode-generator`, `postgres`, `aws4`, `ipaddr.js`. No TypeScript, no ESLint/Prettier config, no external test runner.
- **Language**: All user-facing UI labels, toasts, validation messages, and server error strings are in **Simplified Chinese (`zh-CN`)**.

## Commands

```bash
pnpm install --frozen-lockfile   # Install dependencies
pnpm dev                         # Start API server (127.0.0.1:3211) + Vite dev server (127.0.0.1:3210)
pnpm build                       # Build frontend into dist/ (copies public/ verbatim)
pnpm start                       # Run production server serving API + dist/ on 127.0.0.1:3210
pnpm test                        # Run all tests via `node --test tests/*.test.mjs`
```

- `pnpm dev` runs `src/scripts/dev.mjs`, which spawns `src/server/server.mjs` on port `3211` and Vite on `3210` with `/api` and `/s/` proxied to `3211`.
- Production binds `HOST=127.0.0.1` and `PORT=3210` by default.
- Never commit `dist/`, `.runtime/`, `.pnpm-store/`, `.vercel/`, `.wrangler/`, or `node_modules/`. The `.runtime/` directory is reserved for local runtime data (default SQLite DB and generated worker build artifacts).

## Repository Layout

```text
Dockerfile                    Multi-stage production image (copies only package.json, node_modules/, dist/, src/server/, src/shared/)
.dockerignore                 Excludes git/caches/tests/docs/deploy/serverless files from Docker build context
workers.js                    Cloudflare Workers entrypoint (/api/*, /s/*, scheduled cleanup, static ASSETS + CSP)
wrangler.toml                 Cloudflare Workers & D1 configuration (runs src/scripts/prepare-worker.mjs before bundling)
vercel.mjs / api/subgraft.mjs   Vercel build config & Node.js Function entrypoint
deploy/                       SQL schemas (d1-objects.sql, user-supabase.sql) & optional private-protection module
src/
  main.js                     Browser entry; mounts App.vue and imports @/styles/main.css
  App.vue                     Root Vue shell (AppTopbar, AppSidebar, async views, ModalHost, UiToast)
  styles/                     Modular Tailwind CSS v4 stylesheets
    main.css                  Entry point (@import "tailwindcss", partials, @source exclusions, @custom-variant dark)
    tokens.css                @theme finite design tokens (typography, radii, motion curves, semantic colors/shadows)
    theme.css                 WCAG AA light (:root) & dark (:root[data-theme="dark"]) CSS variables and color-scheme
    editor-themes.css         Syntax-highlighting editor theme variables
    base.css                  @layer base document background, focus ring, auto-reveal scrollbars, reduced motion
    components.css            @layer components control primitives (.subgraft-input, .subgraft-menu-*, .scrollbar-none)
    motion.css                Dialog, collapse, popover (.subgraft-popover), drag-lifting, and transition animations
  stores/                     Reactive application state (per-instance factory, no module-level workspace state)
    index.js                  Barrel export (createSubGraftStore, provideSubGraft, useSubGraft, loadProject, setPath)
    subgraft/                 Domain-split store controllers (index.js, state.js, persistence.js, navigation.js, publication.js, preview.js, templates.js, subscriptions.js, repository.js, config-mutations.js, backup.js)
  composables/                Vue-lifecycle composables (use-* kebab-case)
    use-drag-sort.js          Pointer drag-and-drop reordering composable for sortable cards/lists
    use-popover.js            Shared viewport-clamped popover positioning, Escape/outside-click handling
    use-sliding-indicator.js  Sliding active-item pill indicator composable
    use-scroll-reveal.js      Auto-reveals scrollbars only on elements actively scrolling
  utils/                      Pure JS utilities & domain helpers (zero Vue runtime dependency; directly testable in Node)
    api.js                    JSON fetch wrapper (apiRequest)
    object-path.js            setPath (with prototype pollution guards) & uniqueLabel
    history.js                In-memory Undo/Redo stack (past + future, edit grouping)
    subscriptions.js          Client import URL schemes (TextEncoder UTF-8 Base64), subscription stats/dates
    backup.js                 Download/upload helpers & PBKDF2-SHA-256 + AES-256-GCM encrypted backups
    remote.js                 Native fragment local/remote classifier
    format-label.js           Label key splitting & entry display name helpers
    nav.js                    Sidebar navigation definitions & section names
    scroll.js                 Scroll container helper utilities
    storage.js                Storage provider form/display helpers
    editor-helpers.js         Indentation, auto-pairing, diagnostics parser, lazy completion loader
    editor-highlight.js       Lossless YAML/JSON/CONF syntax highlighter
    editor-completion.js      Lazy-loaded context-aware YAML/JSON/CONF field & value autocompletion
  components/                 Reusable Vue SFCs (no page-level views)
    ui/                       Generic Tailwind Vue primitives (UiButton, UiField, UiSelect, UiMultiSelect, UiSwitch, UiSegmented, UiPanel, UiDisclosure, UiEntryCard, UiEntryList, UiTabs, UiAddRow, UiModal, UiDropdown, UiIcon, UiToast, UiToggleRow, UiTagListEditor, FormattedLabel, ClientLogo)
    subgraft/                 Domain-specific workspace components (CodeEditor, CustomFragmentCard, SectionHeader, ValidationBanner, NativeExtensionsPanel, DnsTextServerList, PolicyMembersEditor, GroupSubscriptionsEditor, RuleSourcesEditor, StorageFields, TemplateMenu)
    layout/                   Shell layout components (AppTopbar.vue, AppSidebar.vue)
    modals/                   Shared CodeEditorModal.vue, dedicated modal SFCs, turnstile-component.js, and lazy-loading ModalHost.vue
  views/                      Page-level views (decomposed into cohesive subviews)
    SubscriptionsView.vue     + subscriptions/{SubscriptionSourcesGrid,SubscriptionTargetBar,SubscriptionLinkCard}.vue
    SettingsView.vue          + settings/{SettingsSyncSection,SettingsBackendsSection,SettingsAppearanceSection,SettingsTemplatesSection}.vue
    config/                   Config workspace pages split by feature & client
      GeneralView.vue         + general/{MihomoGeneral,SingboxGeneral,XrayGeneral,IosGeneral}.vue
      GroupsView.vue          + groups/{PolicyGroupsView,PolicyGroupFields,SingboxOutboundFields,XrayOutboundsView}.vue
      RulesView.vue           + rules/{RulesOnlinePanel,RuleGlobalsPanel,RuleEntryCard}.vue
      DnsView.vue             + dns/{MihomoDns,SingboxDns,SingboxDnsServersTab,SingboxDnsRulesTab,XrayDns,IosDns}.vue
      InboundsView.vue        + inbounds/{SingboxInbounds,SingboxInboundCard,MihomoInbounds,MihomoListenersPanel,XrayInbounds,XrayBuiltinInbounds,XrayExtraInbounds}.vue
      PanelView.vue           Panel & API settings
      MitmView.vue            MITM & Rewrite (Loon / Quantumult X / Shadowrocket)
      PreviewView.vue         Full config preview, live editing, copy, download, export
  shared/                     Isomorphic code shared by browser and server/worker runtimes (zero Node-only imports)
    section-meta.js           Lightweight section metadata, key mappings, and isObjectConfig() (zero schema JSON dependency)
    config-schema.js          Full editor schema resolver (schemaNode, schemaAt); browser autocompletion & schema tests ONLY
    editor-themes.js          Editor theme catalog and defaults
    model.js                  Barrel re-export for src/shared/model/*
    model/                    Split by responsibility (clients.js, defaults.js, entries.js, secrets.js, validate.js)
    compiler.js               Barrel re-export for src/shared/compiler/*
    compiler/                 Isomorphic compiler & validation pipeline (index.js, shared.js, validate.js, mihomo.js, singbox.js, ios.js, nodes.js, comments.js, ini.js, jsonc.js, sections.js)
    section-sync.js           Barrel re-export for src/shared/section-sync/* (browser & tests ONLY; not imported by server/worker)
    section-sync/             Browser-local reverse-sync parsers (index.js, helpers.js, mihomo.js, singbox.js, xray.js, ini.js)
    xray.js                   Xray compilation, node parsing, clashToXray, XRAY_NON_PROXY_PROTOCOLS
    schemas/                  Editor-only client schemas (mihomo.js, mihomo-example.json, sing-box.json, xray.js, ini.js, types.js)
  server/                     Slim HTTP server, upstream proxy, encrypted storage, and publication pipeline
    server.mjs                Node createServer(), static dist/ serving with strict CSP, binds handler.mjs
    handler.mjs               Runtime-agnostic /api/* and /s/<token> router, rate-limit hooks, allowlist & Object.hasOwn guards
    publications.mjs          Managed publication lifecycle, static artifact build vs dynamic refresh leases, encrypted snapshots, token auth & cleanup
    subscriptions.mjs         Upstream subscription fetching, Base64 decoding, Sub-Store conversion, static & dynamic compilePublished helpers
    upstream.mjs              SSRF-hardened public URL validation, DNS/IP policy checks, safe redirect handling
    protection-options.mjs    Optional private-protection hook normalization
    storage/                  Persistence adapters (database.mjs, objects.mjs, source-snapshots.mjs, schema.sql)
    presets.mjs               Builds independent routing and simple client presets (consumed by generate-presets.mjs & tests)
    repositories.mjs          GitHub Git Trees browser for allowlisted REPOS (5-min in-memory cache, path-traversal hardened)
    vendor/                   Pinned Sub-Store standalone ESM bundle (proxy-utils.esm.mjs) & license/notice
  scripts/
    dev.mjs                   Dual-process dev launcher
    generate-presets.mjs      Generates static preset JSON files in public/presets/
    prepare-worker.mjs        Verifies Sub-Store SHA-256 and prepares Workers-compatible bundle via regex export matching
public/
  defaults/                   Native client base templates (mihomo, singbox 1.15, loon, quantumultx, shadowrocket)
  presets/                    Prebuilt routing and simple client presets
  client-icons/               Client icon assets and license notes
tests/                        Node built-in test suites (*.test.mjs)
```

## Architecture & Frontend Conventions

- **Native Vue 3 SFCs + Tailwind CSS v4**: All UI views, modals, and controls are real Vue 3 `<script setup>` components styled with Tailwind utility classes backed by `@theme` tokens in `src/styles/tokens.css` and `src/styles/theme.css`. Never construct UI markup via HTML strings or `v-html` (Vue text interpolation escapes all user data automatically).
- **Path aliases**: Vue SFCs and `src/main.js` use Vite's `@/` alias (`@/*` -> `src/*`, mirrored in `jsconfig.json`). Pure `.js`/`.mjs` modules imported directly by Node tests (`src/stores/*`, `src/utils/*`, `src/shared/*`, `src/server/*`) MUST keep standard relative ESM imports so `node --test` runs natively without a custom loader.
- **Naming conventions**: PascalCase for Vue SFCs (`UiModal.vue`, `RulesView.vue`); kebab-case for JS/MJS/CSS modules (`use-drag-sort.js`, `use-popover.js`, `editor-completion.js`, `section-meta.js`). Vue composables in `src/composables/` always use the `use-` prefix.
- **Shared UI primitives & view decomposition**: Reuse shared components (`CodeEditorModal.vue`, `CustomFragmentCard.vue`, `TemplateMenu.vue`, `usePopover`) and store helpers (`toggleItemEnabled`) rather than duplicating modal, popover, or fragment boilerplate across views.
- **Reactive store isolation**: `createSubGraftStore()` in `src/stores/subgraft/index.js` (re-exported via `src/stores/index.js`) creates per-instance `reactive()` state provided via `provideSubGraft()` / `useSubGraft()`. Do not introduce module-level mutable workspace state (verified by `tests/subgraft.test.mjs`).
- **Browser-local compilation, validation & reverse-sync**: Full/section previews (`src/stores/subgraft/preview.js`), live editor diagnostics (`src/components/subgraft/CodeEditor.vue`), section reverse-sync (`src/shared/section-sync.js`), and export checks (`src/components/modals/ExportModal.vue`) execute locally in the browser against `src/shared/compiler.js` and `src/shared/section-sync.js` without backend round-trips. When a user adds or updates a subscription URL, `ensureSubscriptionNodes()` silently hydrates parsed nodes via `POST /api/source` (`allClients: true`) so full previews work across every client.
- **Debounced persistence, history & conversion link sync**:
  - Use `store.save({ markCustom })` for discrete changes (toggles, selects, add/delete, reorder).
  - Use `store.saveTyping(groupKey, { markCustom })` for continuous text input so edit history and `localStorage` persistence (600 ms) are debounced without serializing the full project on every keystroke; `flushPersist()` runs on `pagehide`/`beforeunload`.
  - Both Undo (`Ctrl/Cmd+Z`) and Redo (`Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y`) are supported via keyboard shortcuts and topbar buttons.
- **Structured validation errors**: `validate()` and `compile()` return both `errors: string[]` and `errorDetails: Array<{ message, section }>`. UI validation jumps use `errorDetails[].section` directly—never guess sections by matching Chinese strings with regex.
- **Design tokens, theming & CSP-safe styling**: Use Tailwind v4 semantic utilities defined in `src/styles/tokens.css` (`bg-surface`, `bg-canvas`, `text-ink-strong`, `text-muted`, `border-line`, `bg-accent`, `rounded-lg`, etc.) so both light and `[data-theme="dark"]` themes stay consistent. Never inject inline `<style>` tags; avoid static inline `style` attributes and reserve dynamic `:style` / `.style` strictly for runtime measurements (drag coordinates, popovers, sliding indicators, editor scroll/caret positioning, autosize textarea height). Reuse icons from `UiIcon.vue`.

## Domain & Compiler Invariants

- **Six supported clients only**: `mihomo`, `singbox`, `loon`, `quantumultx`, `shadowrocket`, `xray`. Always validate dynamic client keys with `Object.hasOwn(CLIENTS, client)`.
- **Server/Worker bundle isolation**: Server, compiler, Vercel, and Cloudflare Workers modules MUST import lightweight section metadata from `src/shared/section-meta.js` and MUST NEVER import `src/shared/config-schema.js`, `src/shared/schemas/*`, or `src/shared/section-sync*` (keeps ~476 KB of editor JSON schemas and browser-only reverse-sync parsers out of serverless/worker bundles). `src/shared/compiler/*`, `src/shared/section-sync/*`, and `src/shared/xray.js` MUST remain browser-safe (zero `node:*` imports).
- **Remote subscriptions vs inline nodes (`inlineNodes`)**:
  - `supportsRemoteSubscriptions(client)` (`src/shared/model/clients.js`) is `true` for `mihomo`, `loon`, and `quantumultx`; `usesRemoteSubscriptions(client, config)` is `true` when remote subscriptions are supported and `!config.inlineNodes`.
  - When `usesRemoteSubscriptions` is `true`, `POST /api/publish` synchronously compiles the static remote-link config in memory (ignoring any client-supplied raw artifact), enforces ruleset allowlist & `maxArtifactBytes`, and persists it with `source_count = 0, built_version = version`. Subsequent `GET /s/<token>` requests serve the stored static artifact directly with zero upstream fetches and zero recompilation; republishing via `POST /api/publish` updates the same `/s/<token>` link in place.
  - When `usesRemoteSubscriptions` is `false` (`singbox`, `xray`, `shadowrocket`, or remote-capable clients with `inlineNodes: true`), `GET /s/<token>` refreshes upstream subscriptions via Sub-Store and recompiles inline nodes under distributed lease coalescing with stale-on-error fallback. Self-hosted mode defaults to `SUBGRAFT_REFRESH_SECONDS=0` (refresh on every pull); `publicMode` enforces a minimum `SUBGRAFT_REFRESH_SECONDS >= 15` (default `60`) and a 15-second forced-refresh cooldown per source on `POST /api/source`.
- **Client format boundaries**:
  - `isObjectConfig(client)` (from `src/shared/section-meta.js`) distinguishes object configs (`mihomo`, `singbox`, `xray`) from INI `.conf` clients (`loon`, `quantumultx`, `shadowrocket`).
  - `singbox` targets **1.15**: do not emit `stack` on TUN inbounds; do not emit removed `block` or `dns` special outbound types (use route rule `action: "reject"` instead, and never include `REJECT` as a selector/urltest outbound member); preserve native route anchors (`sniff`, `resolve`) and separate DNS servers/rules; keep `nativeBase` minimal (unmanaged base extras only) and compile declaratively in one pass without patch-style deletion chains.
  - `mihomo` rulesets use `.mrs`/`.yaml`/`.yml`/`.list`/`.txt`; `singbox` uses `.srs`/`.json`; iOS clients use `.list`. Never rename extensions to disguise an incompatible ruleset format.
  - `xray` downloads JSON directly. Sub-Store normalizes nodes for adaptation via `clashToXray()`.
  - `MITM` features apply only where `CLIENTS[id].mitm` is `true` (`loon`, `quantumultx`, `shadowrocket`).
- **Extension & override layers**: Structured custom fragments live in `nativeExtensionEntries` (validated and compiled in order) and explicit raw section edits live in `sectionOverrides`. Legacy override/migration fields (`advanced`, `nativeExtensions`, `nativeIni`, `singbox.inbound`, `prepareMitmEntries`) have been removed and are stripped by `validateProject()` and `stripSecrets()`.
- **Non-destructive entry toggles**: Disabled rules, groups, balancers, DNS rows, native extensions, inbounds, and MITM items remain in project state via `entryEnabled` (keyed with `entryStateKey()`), are excluded from active compiled configs by `activeClientConfig()`, and are emitted as comments in YAML/JSONC/CONF previews.
- **Single source of truth across compiler, section-sync & editor**: Share section keys via `src/shared/section-meta.js`, inbound/listener constants via `src/shared/model.js`, and sing-box/Xray match-key helpers via `src/shared/compiler/shared.js` / `src/shared/xray.js`. When adding/changing client config fields or sections, keep `src/shared/model/*`, `src/shared/section-meta.js`, `src/shared/config-schema.js`, `src/shared/schemas/*`, `src/shared/compiler/*` (or `src/shared/xray.js`), `src/shared/section-sync/*`, and `src/views/config/*` in sync so section previews, reverse-sync, validation, and editor autocompletion agree.

## Security & Privacy Requirements

- **Unified secret stripping (`src/shared/model/secrets.js`)**: `SENSITIVE_TEXT_RE`, `hasSensitiveText()`, `stripSensitiveObject()`, and `stripSecrets()` / `publicTemplate()` form the single source of truth for credential detection and redaction (re-exported via `src/shared/model.js`). Do not add ad-hoc duplicate secret regexes or manual field lists elsewhere (for example, `src/stores/subgraft/publication.js` delegates `hasVolatileDraft()` directly to `publicTemplate()`). `localStorage` (`subgraft-v1`), ordinary project backups, and `publicTemplate()` MUST strip subscription URLs, fetched/imported nodes, `sectionOverrides`, secret-containing `nativeExtensionEntries`, `panel.secret`, inbound/outbound credentials, MITM `p12`/`passphrase`, and nested sensitive fields in `native`/`nativeObject`/`nativeBase`. Whenever you add a new credential or sensitive field to `model/`, update `secrets.js` and `validateProject()` and add test coverage.
- **Server request safety (`src/server/handler.mjs`, `src/server/server.mjs`, `workers.js`, `vercel.mjs`)**:
  - Keep the slim API surface: `GET /api/health`, `GET /api/cleanup` (cron-secret gated), `GET /api/rules`, `POST /api/verify`, `POST /api/source`, `POST /api/parse-nodes`, `POST /api/storage/test`, `POST /api/publish`, `POST /api/publish/{revoke,rotate,status,draft,rotate-management,workspace}`, and `GET /s/<token>`. Do not re-expose browser-local compile/section-sync/editor-validation endpoints on the server.
  - Preserve same-origin / `Sec-Fetch-Site: cross-site` rejection and `application/json` checks on `/api/*`.
  - Preserve rate-limit hook (`chargeApi`) coverage across all high-cost endpoints (leaving `/api/health` exempt and `/api/cleanup` cron-secret gated), and authorize management tokens before payload validation in `publications.mjs`.
  - Preserve `Object.hasOwn(CLIENTS, ...)` checks for all dynamic client lookups across API endpoints and parsers.
  - Preserve `validateRuleSourceUrl()` (`src/shared/compiler/shared.js`) HTTPS + allowlisted `REPOS` prefix checks, query/fragment rejection, and percent-decoded path-traversal (`.`, `..`, `\`) rejection for remote ruleset URLs, and preserve folder-path sanitization in `listRepository()`.
  - Never trust client-submitted raw `artifact` blobs on `POST /api/publish`; always compile static artifacts server-side from validated structured config and enforce `maxConfigBytes` / `maxArtifactBytes`.
  - Preserve the 12 MB payload cap (`MAX`), `AbortSignal.timeout`, `dist/` path-traversal containment, and production CSP (`style-src 'self'; style-src-attr 'unsafe-inline'` with strict `script-src` and `object-src 'none'`).
  - Keep separate hashed management and read tokens, encrypted payloads, and versioned refresh leases in the publishing backend.
- **Prototype pollution**: Keep `__proto__`, `prototype`, and `constructor` guards in `deepMerge()` (including recursive array/object validation in `src/shared/compiler/shared.js`) and `setPath()` (`src/utils/object-path.js`).

## Testing & Verification

Run `pnpm test` (or `node --test tests/*.test.mjs`) after every change. Tests use `node:test` and `node:assert/strict` with ephemeral `createServer()` instances (port `0`) and mocked `globalThis.fetch`—no live network or external conversion service is required.

- `tests/compiler.test.mjs` — compilation for all clients/presets, `inlineNodes` remote vs inline output, sing-box 1.15 invariants & structured `errorDetails`, `activeClientConfig`, `deepMerge`, custom rules, section previews/overrides, `validateEditor`, unified secret redaction, and `section-sync` round-trips.
- `tests/schema.test.mjs` — `editorCompletion`, `schemaAt`, `section-meta.js` schema-isolation verification, Xray presets/compilation/secrets, visualized schema fields, multi-inbounds & sing-box dual cache decoupling.
- `tests/server.test.mjs` — slim HTTP API endpoints, removal of frontend-migrated compile/section-sync/preview/validate-editor endpoints, ruleset allowlist & traversal rejection, prototype-key client rejection, rate-limit coverage across high-cost endpoints, and static serving & CSP headers.
- `tests/subscriptions.test.mjs` — client import URLs (including UTF-8/non-ASCII Base64), subscription stats/dates, preferences & `stripSecrets`.
- `tests/publications.test.mjs` — static remote-link publishing & in-place updates, dynamic inline-node pulling & refresh leases, public-mode anti-abuse cooldowns & refresh floor, statistics, management/read tokens, quotas, storage tests, and cleanup.
- `tests/subgraft.test.mjs` — SubGraft store isolation, browser-local preview/section-sync/validation, `inlineNodes` toggling & template preservation, encrypted backups, template install/reset, edit history Undo/Redo, debounced typing persistence, `hasVolatileDraft`/`toggleItemEnabled`, structured validation routing, and prototype pollution guards.
- `deploy/private-protection/protection.test.mjs` — optional private-protection Turnstile verification, per-IP/per-link/upstream/management rate limits, and rotation quotas.

When changing frontend code, CSS, or Vite config, also run `pnpm build` to verify the production bundle compiles cleanly.
