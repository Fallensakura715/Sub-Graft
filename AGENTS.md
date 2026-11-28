# AGENTS.md

Guidance for coding agents working in `subscription-studio` (订阅工坊).

## Project Overview

Subscription Studio is a local-first web application and Node.js HTTP server that edits structured proxy configuration projects and compiles native configs for six clients: `mihomo` (YAML), `singbox` 1.15 (JSON), `loon` (CONF), `quantumultx` (CONF), `shadowrocket` (CONF), and `xray` (JSON). It integrates with SubConverter for node fetching, browses allowlisted GitHub ruleset repositories, and publishes static or dynamic `/s/<token>` pull links.

- **Stack**: Plain ES Modules (`"type": "module"`), Node.js `>=20.19.0`, `pnpm` (`pnpm@11.25.0`), Vue 3 SFC (`<script setup>`), Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `yaml`, `qrcode-generator`. No TypeScript, no ESLint/Prettier config, no external test runner.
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
- Never commit `dist/`, `.runtime/`, or `node_modules/`. Note `.runtime/` may hold local QA files or `published.json`—treat it as runtime data, not source.

## Repository Layout

```text
src/
  main.js                     Browser entry; mounts App.vue and imports @/styles/main.css
  App.vue                     Root Vue shell (AppTopbar, AppSidebar, async views, ModalHost, UiToast)
  styles/                     Modular Tailwind CSS v4 stylesheets
    main.css                  Entry point (@import "tailwindcss", partials, @source exclusions, @custom-variant dark)
    tokens.css                @theme finite design tokens (typography, radii, motion curves, semantic colors/shadows)
    theme.css                 WCAG AA light (:root) & dark (:root[data-theme="dark"]) CSS variables
    base.css                  @layer base document background, focus ring, auto-reveal scrollbars, reduced motion
    components.css            @layer components control primitives (.studio-input, .studio-menu-*, .scrollbar-none)
    motion.css                Dialog, collapse, popover, drag-lifting, and view/tab/sidebar/completion animations
  stores/                     Reactive application state (per-instance factory, no module-level workspace state)
    index.js                  Barrel export (createStudioStore, provideStudio, useStudio, loadProject, setPath)
    studio/                   Domain-split store controllers (index.js, state.js, persistence.js, navigation.js, conversion-link.js, preview.js, templates.js, subscriptions.js, repository.js, config-mutations.js, backup.js)
  composables/                Vue-lifecycle composables (use-* kebab-case)
    use-drag-sort.js          Pointer drag-and-drop reordering composable for sortable cards/lists
    use-sliding-indicator.js  Sliding active-item pill indicator composable
    use-scroll-reveal.js      Auto-reveals scrollbars only on elements actively scrolling
  utils/                      Pure JS utilities & domain helpers (zero Vue runtime dependency; directly testable in Node)
    api.js                    JSON fetch wrapper (apiRequest)
    object-path.js            setPath (with prototype pollution guards) & uniqueLabel
    history.js                In-memory Undo/Redo stack (past + future, edit grouping)
    conversion.js             SubConverter URL builder, client import URL schemes, subscription stats/dates
    backup.js                 Download/upload helpers & PBKDF2-SHA-256 + AES-256-GCM encrypted backups
    remote.js                 Native fragment local/remote classifier
    format-label.js           Label key splitting & entry display name helpers
    nav.js                    Sidebar navigation definitions & section names
    editor-helpers.js         Indentation, auto-pairing, diagnostics parser, lazy completion loader
    editor-completion.js      Lazy-loaded context-aware YAML/JSON/CONF field & value autocompletion
  components/                 Reusable Vue SFCs (no page-level views)
    ui/                       Generic Tailwind Vue primitives (UiButton, UiField, UiSelect, UiSwitch, UiSegmented, UiPanel, UiDisclosure, UiEntryCard, UiTabs, UiAddRow, UiModal, UiDropdown, UiIcon, UiToast, UiToggleRow, FormattedLabel, ClientLogo)
    studio/                   Domain-specific workspace components (CodeEditor, SectionHeader, ValidationBanner, NativeExtensionsPanel, DnsTextServerList, PolicyMembersEditor, TemplateMenu)
    layout/                   Shell layout components (AppTopbar.vue, AppSidebar.vue)
    modals/                   Dedicated modal SFCs + lazy-loading ModalHost.vue
  views/                      Page-level views
    ConversionView.vue        Subscription sources, target clients, backend/template picker, generated link
    SettingsView.vue          Preferences, backends, theme picker, backups, project configs & custom templates
    config/                   Config workspace pages split by feature & client
      GeneralView.vue         + general/{MihomoGeneral,SingboxGeneral,XrayGeneral,IosGeneral}.vue
      GroupsView.vue          + groups/{PolicyGroupsView,XrayOutboundsView}.vue
      RulesView.vue           Rule arrangement, online rulesets, sing-box route globals
      DnsView.vue             + dns/{MihomoDns,SingboxDns,XrayDns,IosDns}.vue
      InboundsView.vue        + inbounds/{SingboxInbounds,MihomoInbounds,XrayInbounds}.vue
      PanelView.vue           Panel & API settings
      MitmView.vue            MITM & Rewrite (Loon / Quantumult X / Shadowrocket)
      PreviewView.vue         Full config preview, live editing, copy, download, export
  shared/                     Code shared by browser and Node server
    model.js                  Barrel re-export for src/shared/model/*
    model/                    Split by responsibility (clients.js, defaults.js, entries.js, secrets.js, validate.js)
    config-schema.js          Section-to-key mappings and schema resolver (schemaNode, schemaAt)
    schemas/                  Client schemas (mihomo.js, mihomo-example.json, sing-box.json, xray.js, ini.js, types.js)
  server/                     Node HTTP server and compilation pipeline
    server.mjs                createServer(), /api/* endpoints, /s/<token> publishing, static dist/ serving
    compiler.mjs              Barrel re-export for src/server/compiler/*
    compiler/                 Split by responsibility (index.mjs, shared.mjs, validate.mjs, mihomo.mjs, singbox.mjs, ios.mjs, nodes.mjs)
    xray.mjs                  Xray compilation, node parsing, clashToXray
    presets.mjs               Builds fakeip/realip presets from public/defaults/
    repositories.mjs          GitHub Git Trees browser for allowlisted REPOS (5-min in-memory cache)
    rule-adapter.mjs          Lossless list normalization and inlining for iOS clients
    section-sync.mjs          Parses edited section code back into structured client config (/api/apply-section)
  scripts/dev.mjs             Dual-process dev launcher
public/
  defaults/                   Source default templates (singbox-1.15.json, ios-default.conf)
  client-icons/               Client icon assets and license notes
tests/                        Node built-in test suites (*.test.mjs)
```

## Architecture & Frontend Conventions

- **Native Vue 3 SFCs + Tailwind CSS v4**: All UI views, modals, and controls are real Vue 3 `<script setup>` components styled with Tailwind utility classes backed by `@theme` tokens in `src/styles/tokens.css` and `src/styles/theme.css`. Never construct UI markup via HTML strings or `v-html` (Vue text interpolation escapes all user data automatically).
- **Path aliases**: Vue SFCs and `src/main.js` use Vite's `@/` alias (`@/*` -> `src/*`, mirrored in `jsconfig.json`). Pure `.js`/`.mjs` modules imported directly by Node tests (`src/stores/*`, `src/utils/*`, `src/shared/*`, `src/server/*`) MUST keep standard relative ESM imports so `node --test` runs natively without a custom loader.
- **Naming conventions**: PascalCase for Vue SFCs (`UiModal.vue`, `RulesView.vue`); kebab-case for JS/MJS/CSS modules (`use-drag-sort.js`, `editor-completion.js`, `section-sync.mjs`). Vue composables in `src/composables/` always use the `use-` prefix.
- **Reactive store isolation**: `createStudioStore()` in `src/stores/studio/index.js` (re-exported via `src/stores/index.js`) creates per-instance `reactive()` state provided via `provideStudio()` / `useStudio()`. Do not introduce module-level mutable workspace state (verified by `tests/studio.test.mjs`).
- **Debounced persistence, history & conversion link sync**:
  - Use `store.save({ markCustom })` for discrete changes (toggles, selects, add/delete, reorder).
  - Use `store.saveTyping(groupKey, { markCustom })` for continuous text input so edit history, `localStorage` persistence (600 ms), and `/api/conversion-link` sync (800 ms) are debounced without serializing the full project on every keystroke; `flushPersist()` runs on `pagehide`/`beforeunload`.
  - Both Undo (`Ctrl/Cmd+Z`) and Redo (`Ctrl/Cmd+Shift+Z` / `Ctrl+Y`) are supported via keyboard shortcuts and topbar buttons.
- **Structured validation errors**: `validate()` and `compile()` return both `errors: string[]` and `errorDetails: Array<{ message, section }>`. UI validation jumps use `errorDetails[].section` directly—never guess sections by matching Chinese strings with regex.
- **Design tokens & theming**: Use Tailwind v4 semantic utilities defined in `src/styles/tokens.css` (`bg-surface`, `bg-canvas`, `text-ink-strong`, `text-muted`, `border-line`, `bg-accent`, `rounded-lg`, etc.) so both light and `[data-theme="dark"]` themes stay consistent. Reuse icons from `UiIcon.vue`.

## Domain & Compiler Invariants

- **Six supported clients only**: `mihomo`, `singbox`, `loon`, `quantumultx`, `shadowrocket`, `xray` (there is no `surge` client; `shadowrocket` uses SubConverter `target=surge&ver=4` internally).
- **Client format boundaries**:
  - `isObjectConfig(client)` distinguishes object configs (`mihomo`, `singbox`, `xray`) from INI `.conf` clients (`loon`, `quantumultx`, `shadowrocket`).
  - `singbox` targets **1.15**: do not emit `stack` on TUN inbounds; do not emit removed `block` or `dns` special outbound types (use route rule `action: "reject"` instead, and never include `REJECT` as a selector/urltest outbound member); preserve native route anchors (`sniff`, `resolve`) and separate DNS servers/rules.
  - `mihomo` rulesets use `.mrs`/`.yaml`/`.yml`/`.list`/`.txt`; `singbox` uses `.srs`/`.json`; iOS clients use `.list`. Never rename extensions to disguise an incompatible ruleset format.
  - `xray` has no SubConverter "backend default" mode and no URL-scheme import (downloads JSON directly). SubConverter node conversion uses the Clash target adapted via `clashToXray()`.
  - `MITM` features apply only where `CLIENTS[id].mitm` is `true` (`loon`, `quantumultx`, `shadowrocket`).
- **Non-destructive entry toggles**: Disabled rules, groups, balancers, DNS rows, native extensions, inbounds, and MITM items remain in project state via `entryEnabled` (keyed with `entryStateKey()`) and are filtered out by `activeClientConfig()` during compilation.
- **Schemas power both compiler and editor**: When adding/changing client config fields or sections, keep `src/shared/model/*`, `src/shared/config-schema.js`, `src/shared/schemas/*`, `src/server/compiler/*` (or `xray.mjs`), `src/server/section-sync.mjs`, and `src/views/config/*` in sync so section previews, reverse-sync, validation, and editor autocompletion agree.

## Security & Privacy Requirements

- **Secret stripping (`stripSecrets`)**: `localStorage` (`subscription-studio-v1`), ordinary project backups, and `publicTemplate()` MUST strip subscription URLs, fetched/imported nodes, `advanced`, `sectionOverrides`, `nativeExtensions`, secret-containing `nativeExtensionEntries`, `panel.secret`, inbound usernames/passwords, MITM `p12`/`passphrase`, and Quantumult X `nativeIni` server/credential lines. Whenever you add a new credential or sensitive field to `model/`, update both `stripSecrets()` and `validateProject()` and add test coverage.
- **Server request safety (`src/server/server.mjs`)**:
  - Preserve same-origin / `Sec-Fetch-Site: cross-site` rejection and `application/json` checks on `/api/*`.
  - Preserve `validRaw()` HTTPS + allowlisted `REPOS` checks for remote ruleset fetching.
  - Preserve the 12 MB payload cap (`MAX`), `AbortSignal.timeout`, and `dist/` path-traversal containment.
  - Preserve atomic `0o600` writes for `.runtime/published.json` and 32-char token validation (`validToken`).
- **Prototype pollution**: Keep `__proto__`, `prototype`, and `constructor` guards in `deepMerge()` (`src/server/compiler/shared.mjs`) and `setPath()` (`src/utils/object-path.js`).

## Testing & Verification

Run `pnpm test` after every change. Tests use `node:test` and `node:assert/strict` with ephemeral `createServer()` instances (port `0`) and mocked `globalThis.fetch`—no live network or SubConverter instance is required.

- `tests/compiler.test.mjs` — compilation for all clients/presets, sing-box 1.15 `block` removal & structured `errorDetails`, `activeClientConfig`, `deepMerge`, custom rules, section previews/overrides, MITM migration.
- `tests/schema.test.mjs` — `editorCompletion`, `schemaAt`, Xray presets/compilation/secrets, visualized schema fields.
- `tests/server.test.mjs` — HTTP API endpoints, ruleset allowlist, SubConverter fallback, publish/revoke, conversion link write deduplication, editor validation, apply-section sync.
- `tests/conversion.test.mjs` — backend links, client import URLs, subscription stats/dates, preferences & `stripSecrets`.
- `tests/studio.test.mjs` — studio store isolation, encrypted backups, template install/reset, edit history Undo/Redo, debounced typing persistence, structured validation routing, prototype pollution guards.

When changing frontend code, CSS, or Vite config, also run `pnpm build` to verify the production bundle compiles cleanly.
