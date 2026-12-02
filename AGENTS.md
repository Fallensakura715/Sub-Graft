# AGENTS.md

Guidance for coding agents working on SubGraft.

## Project Overview

SubGraft is a local-first web application and Node.js / Vercel / Cloudflare Workers HTTP service that edits structured proxy configuration projects and compiles native configs for six clients: `mihomo` (YAML), `singbox` 1.15 (JSON), `loon` (CONF), `quantumultx` (CONF), `shadowrocket` (CONF), and `xray` (JSON). It embeds Sub-Store's standalone node parser and converter, browses allowlisted GitHub ruleset repositories, and explicitly publishes dynamic `/s/<token>` pull links.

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
Dockerfile                    Multi-stage production image (copies only package.json, node_modules/, dist/, public/defaults/, src/server/, src/shared/)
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
  shared/                     Code shared by browser and server/worker runtimes
    section-meta.js           Lightweight section metadata, key mappings, and isObjectConfig() (zero schema JSON dependency)
    config-schema.js          Full editor schema resolver (schemaNode, schemaAt); browser autocompletion & schema tests ONLY
    editor-themes.js          Editor theme catalog and defaults
    model.js                  Barrel re-export for src/shared/model/*
    model/                    Split by responsibility (clients.js, defaults.js, entries.js, secrets.js, validate.js)
    schemas/                  Editor-only client schemas (mihomo.js, mihomo-example.json, sing-box.json, xray.js, ini.js, types.js)
  server/                     HTTP server, storage, and compilation pipeline
    server.mjs                Node createServer(), static dist/ serving with strict CSP, binds handler.mjs
    handler.mjs               Runtime-agnostic /api/* and /s/<token> router, rate-limit hooks, allowlist & Object.hasOwn guards
    publications.mjs          Managed publication lifecycle, encrypted snapshots, refresh leases, token auth & cleanup
    subscriptions.mjs         Upstream subscription fetching, Base64 decoding, Sub-Store conversion, compiled output caching
    upstream.mjs              SSRF-hardened public URL validation, DNS/IP policy checks, safe redirect handling
    protection-options.mjs    Optional private-protection hook normalization
    storage/                  Persistence adapters (database.mjs, objects.mjs, source-snapshots.mjs, schema.sql)
    compiler.mjs              Barrel re-export for src/server/compiler/*
    compiler/                 Modular compiler pipeline (index.mjs, shared.mjs, validate.mjs, mihomo.mjs, singbox.mjs, ios.mjs, nodes.mjs, comments.mjs, ini.mjs, jsonc.mjs, sections.mjs)
    section-sync.mjs          Barrel re-export for src/server/section-sync/*
    section-sync/             Modular reverse-sync parsers (index.mjs, helpers.mjs, mihomo.mjs, singbox.mjs, xray.mjs, ini.mjs)
    xray.mjs                  Xray compilation, node parsing, clashToXray, XRAY_NON_PROXY_PROTOCOLS
    presets.mjs               Builds independent routing and simple client presets
    repositories.mjs          GitHub Git Trees browser for allowlisted REPOS (5-min in-memory cache, path-traversal hardened)
    rule-adapter.mjs          Lossless list normalization and inlining for iOS clients
    vendor/                   Pinned Sub-Store standalone ESM bundle (proxy-utils.esm.mjs) & license/notice
  scripts/
    dev.mjs                   Dual-process dev launcher
    prepare-worker.mjs        Verifies Sub-Store SHA-256 and prepares Workers-compatible bundle via regex export matching
public/
  defaults/                   Native sing-box routing defaults (singbox-1.15.json)
  client-icons/               Client icon assets and license notes
tests/                        Node built-in test suites (*.test.mjs)
```

## Architecture & Frontend Conventions

- **Native Vue 3 SFCs + Tailwind CSS v4**: All UI views, modals, and controls are real Vue 3 `<script setup>` components styled with Tailwind utility classes backed by `@theme` tokens in `src/styles/tokens.css` and `src/styles/theme.css`. Never construct UI markup via HTML strings or `v-html` (Vue text interpolation escapes all user data automatically).
- **Path aliases**: Vue SFCs and `src/main.js` use Vite's `@/` alias (`@/*` -> `src/*`, mirrored in `jsconfig.json`). Pure `.js`/`.mjs` modules imported directly by Node tests (`src/stores/*`, `src/utils/*`, `src/shared/*`, `src/server/*`) MUST keep standard relative ESM imports so `node --test` runs natively without a custom loader.
- **Naming conventions**: PascalCase for Vue SFCs (`UiModal.vue`, `RulesView.vue`); kebab-case for JS/MJS/CSS modules (`use-drag-sort.js`, `use-popover.js`, `editor-completion.js`, `section-meta.js`). Vue composables in `src/composables/` always use the `use-` prefix.
- **Shared UI primitives & view decomposition**: Reuse shared components (`CodeEditorModal.vue`, `CustomFragmentCard.vue`, `TemplateMenu.vue`, `usePopover`) and store helpers (`toggleItemEnabled`) rather than duplicating modal, popover, or fragment boilerplate across views.
- **Reactive store isolation**: `createSubGraftStore()` in `src/stores/subgraft/index.js` (re-exported via `src/stores/index.js`) creates per-instance `reactive()` state provided via `provideSubGraft()` / `useSubGraft()`. Do not introduce module-level mutable workspace state (verified by `tests/subgraft.test.mjs`).
- **Debounced persistence, history & conversion link sync**:
  - Use `store.save({ markCustom })` for discrete changes (toggles, selects, add/delete, reorder).
  - Use `store.saveTyping(groupKey, { markCustom })` for continuous text input so edit history and `localStorage` persistence (600 ms) are debounced without serializing the full project on every keystroke; `flushPersist()` runs on `pagehide`/`beforeunload`.
  - Both Undo (`Ctrl/Cmd+Z`) and Redo (`Ctrl/Cmd+Shift+Z` / `Ctrl+Y`) are supported via keyboard shortcuts and topbar buttons.
- **Structured validation errors**: `validate()` and `compile()` return both `errors: string[]` and `errorDetails: Array<{ message, section }>`. UI validation jumps use `errorDetails[].section` directly—never guess sections by matching Chinese strings with regex.
- **Design tokens, theming & CSP-safe styling**: Use Tailwind v4 semantic utilities defined in `src/styles/tokens.css` (`bg-surface`, `bg-canvas`, `text-ink-strong`, `text-muted`, `border-line`, `bg-accent`, `rounded-lg`, etc.) so both light and `[data-theme="dark"]` themes stay consistent. Never inject inline `<style>` tags; avoid static inline `style` attributes and reserve dynamic `:style` / `.style` strictly for runtime measurements (drag coordinates, popovers, sliding indicators, editor scroll/caret positioning, autosize textarea height). Reuse icons from `UiIcon.vue`.

## Domain & Compiler Invariants

- **Six supported clients only**: `mihomo`, `singbox`, `loon`, `quantumultx`, `shadowrocket`, `xray`. Always validate dynamic client keys with `Object.hasOwn(CLIENTS, client)`.
- **Server/Worker schema isolation**: Server, compiler, section-sync, Vercel, and Cloudflare Workers modules MUST import lightweight section metadata from `src/shared/section-meta.js` and MUST NEVER import `src/shared/config-schema.js` or `src/shared/schemas/*` (keeps ~476 KB of editor JSON schemas out of serverless/worker bundles).
- **Client format boundaries**:
  - `isObjectConfig(client)` (from `src/shared/section-meta.js`) distinguishes object configs (`mihomo`, `singbox`, `xray`) from INI `.conf` clients (`loon`, `quantumultx`, `shadowrocket`).
  - `singbox` targets **1.15**: do not emit `stack` on TUN inbounds; do not emit removed `block` or `dns` special outbound types (use route rule `action: "reject"` instead, and never include `REJECT` as a selector/urltest outbound member); preserve native route anchors (`sniff`, `resolve`) and separate DNS servers/rules; keep `nativeBase` minimal (unmanaged base extras only) and compile declaratively in one pass without patch-style deletion chains.
  - `mihomo` rulesets use `.mrs`/`.yaml`/`.yml`/`.list`/`.txt`; `singbox` uses `.srs`/`.json`; iOS clients use `.list`. Never rename extensions to disguise an incompatible ruleset format.
  - `xray` downloads JSON directly. Sub-Store normalizes nodes for adaptation via `clashToXray()`.
  - `MITM` features apply only where `CLIENTS[id].mitm` is `true` (`loon`, `quantumultx`, `shadowrocket`).
- **Extension & override layers**: Structured custom fragments live in `nativeExtensionEntries` (validated and compiled in order) and explicit raw section edits live in `sectionOverrides`. Legacy override/migration fields (`advanced`, `nativeExtensions`, `nativeIni`, `singbox.inbound`, `prepareMitmEntries`) have been removed and are stripped by `validateProject()` and `stripSecrets()`.
- **Non-destructive entry toggles**: Disabled rules, groups, balancers, DNS rows, native extensions, inbounds, and MITM items remain in project state via `entryEnabled` (keyed with `entryStateKey()`), are excluded from active compiled configs by `activeClientConfig()`, and are emitted as comments in YAML/JSONC/CONF previews.
- **Single source of truth across compiler, section-sync & editor**: Share section keys via `src/shared/section-meta.js`, inbound/listener constants via `src/shared/model.js`, and sing-box/Xray match-key helpers via `src/server/compiler/shared.mjs` / `src/server/xray.mjs`. When adding/changing client config fields or sections, keep `src/shared/model/*`, `src/shared/section-meta.js`, `src/shared/config-schema.js`, `src/shared/schemas/*`, `src/server/compiler/*` (or `xray.mjs`), `src/server/section-sync/*`, and `src/views/config/*` in sync so section previews, reverse-sync, validation, and editor autocompletion agree.

## Security & Privacy Requirements

- **Unified secret stripping (`src/shared/model/secrets.js`)**: `SENSITIVE_TEXT_RE`, `hasSensitiveText()`, `stripSensitiveObject()`, and `stripSecrets()` / `publicTemplate()` form the single source of truth for credential detection and redaction (re-exported via `src/shared/model.js`). Do not add ad-hoc duplicate secret regexes or manual field lists elsewhere (for example, `src/stores/subgraft/publication.js` delegates `hasVolatileDraft()` directly to `publicTemplate()`). `localStorage` (`subgraft-v1`), ordinary project backups, and `publicTemplate()` MUST strip subscription URLs, fetched/imported nodes, `sectionOverrides`, secret-containing `nativeExtensionEntries`, `panel.secret`, inbound/outbound credentials, MITM `p12`/`passphrase`, and nested sensitive fields in `native`/`nativeObject`/`nativeBase`. Whenever you add a new credential or sensitive field to `model/`, update `secrets.js` and `validateProject()` and add test coverage.
- **Server request safety (`src/server/handler.mjs`, `src/server/server.mjs`, `workers.js`, `vercel.mjs`)**:
  - Preserve same-origin / `Sec-Fetch-Site: cross-site` rejection and `application/json` checks on `/api/*`.
  - Preserve rate-limit hook (`chargeApi`) coverage across all high-cost endpoints (leaving `/api/health` exempt and `/api/cleanup` cron-secret gated), and authorize management tokens before payload validation in `publications.mjs`.
  - Preserve `Object.hasOwn(CLIENTS, ...)` checks for all dynamic client lookups across API endpoints and parsers.
  - Preserve `validRaw()` HTTPS + allowlisted `REPOS` prefix checks, query/fragment rejection, and percent-decoded path-traversal (`.`, `..`, `\`) rejection for remote ruleset fetching, and preserve folder-path sanitization in `listRepository()`.
  - Preserve the 12 MB payload cap (`MAX`), `AbortSignal.timeout`, `dist/` path-traversal containment, and production CSP (`style-src 'self'; style-src-attr 'unsafe-inline'` with strict `script-src` and `object-src 'none'`).
  - Keep separate hashed management and read tokens, encrypted payloads, and versioned refresh leases in the publishing backend.
- **Prototype pollution**: Keep `__proto__`, `prototype`, and `constructor` guards in `deepMerge()` (including recursive array/object validation in `src/server/compiler/shared.mjs`) and `setPath()` (`src/utils/object-path.js`).

## Testing & Verification

Run `pnpm test` (or `node --test tests/*.test.mjs`) after every change. Tests use `node:test` and `node:assert/strict` with ephemeral `createServer()` instances (port `0`) and mocked `globalThis.fetch`—no live network or external conversion service is required.

- `tests/compiler.test.mjs` — compilation for all clients/presets, sing-box 1.15 invariants & structured `errorDetails`, `activeClientConfig`, `deepMerge`, custom rules, section previews/overrides, unified secret redaction, and `section-sync` round-trips.
- `tests/schema.test.mjs` — `editorCompletion`, `schemaAt`, `section-meta.js` schema-isolation verification, Xray presets/compilation/secrets, visualized schema fields, multi-inbounds & sing-box dual cache decoupling.
- `tests/server.test.mjs` — HTTP API endpoints, ruleset allowlist & traversal rejection, prototype-key client rejection, rate-limit coverage across high-cost endpoints, static serving & CSP headers, editor validation, apply-section sync.
- `tests/subscriptions.test.mjs` — client import URLs (including UTF-8/non-ASCII Base64), subscription stats/dates, preferences & `stripSecrets`.
- `tests/publications.test.mjs` — dynamic pulling, refresh leases, statistics, management/read tokens, quotas, storage tests, and cleanup.
- `tests/subgraft.test.mjs` — SubGraft store isolation, encrypted backups, template install/reset, edit history Undo/Redo, debounced typing persistence, `hasVolatileDraft`/`toggleItemEnabled`, structured validation routing, prototype pollution guards.

When changing frontend code, CSS, or Vite config, also run `pnpm build` to verify the production bundle compiles cleanly.
