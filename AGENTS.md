# AGENTS.md

Guidance for coding agents working in `subscription-studio` (订阅工坊).

## Project Overview

Subscription Studio is a local-first web application and Node.js HTTP server that edits structured proxy configuration projects and compiles native configs for six clients: `mihomo` (YAML), `singbox` 1.15 (JSON), `loon` (CONF), `quantumultx` (CONF), `shadowrocket` (CONF), and `xray` (JSON). It integrates with SubConverter for node fetching, browses allowlisted GitHub ruleset repositories, and publishes static or dynamic `/s/<token>` pull links.

- **Stack**: Plain ES Modules (`"type": "module"`), Node.js `>=20.19.0`, `pnpm` (`pnpm@11.25.0`), Vue 3, Vite 6, `yaml`, `qrcode-generator`, plain CSS. No TypeScript, no ESLint/Prettier config, no external test runner.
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
  main.js                 Browser entry; mounts App.vue and imports style.css + app.css
  App.vue                 Root shell (<StudioShell />, #toast, <dialog id="modal">)
  components/
    StudioShell.vue       Delegates click/input/change/keydown; re-renders on viewVersion
    StudioMarkup.js       Parses HTML markup strings into Vue VNodes
  studio/                 Frontend state, rendering, editors, drag-and-drop, actions
    useStudio.js          Wires all studio modules via Object.assign and Vue lifecycle hooks
    state.js              Per-instance reactive state (viewMarkup, viewVersion, project, editor drafts)
    app.js                Top-level shell, conversion page, settings page, conversion link sync
    layout.js             Page routing, validation banner, modal rendering, scroll & FLIP motion
    session.js            Undo/redo checkpoints, localStorage persistence, API helper, template install/reset
    clicks.js             Delegated click dispatcher (nav, validation jump, [data-action])
    fields.js             Delegated input/change dispatcher ([data-bind], [data-code-editor], etc.)
    forms.js              Shared HTML form/entry/tab/add-row builders
    editor.js             Code editor editing helpers, diagnostics, validation
    editor-completion.js  Context-aware YAML/JSON/CONF field & value autocompletion
    conversion.js         SubConverter URL builder, client import URL schemes, subscription stats
    backup.js             Download/upload helpers and PBKDF2-SHA-256 + AES-256-GCM encrypted backups
    actions/              Action handlers grouped by feature (common, rules, dns, groups, network, preview, subscriptions, templates, backup)
    views/                Markup generators per config page (setup, rule, dns, group, network, mitm, general, preview)
    lucide.js             Inline SVG glyph definitions
  shared/                 Code shared by browser and Node server
    model.js              CLIENTS, REPOS, RULE_TYPES, project/client defaults, activeClientConfig, stripSecrets, validateProject
    config-schema.js      Section-to-key mappings and schema resolver (schemaNode, schemaAt)
    schemas/              Client schemas (mihomo.js, mihomo-example.json, sing-box.json, xray.js, ini.js, types.js)
  server/                 Node HTTP server and compilation pipeline
    server.mjs            createServer(), /api/* endpoints, /s/<token> publishing, static dist/ serving
    compiler.mjs          Validation, Mihomo/sing-box/iOS compilation, section extract/validate, node parsing, clashToSingbox
    xray.mjs              Xray compilation, node parsing, clashToXray
    presets.mjs           Builds fakeip/realip presets from public/defaults/
    repositories.mjs      GitHub Git Trees browser for allowlisted REPOS (5-min in-memory cache)
    rule-adapter.mjs      Lossless list normalization and inlining for iOS clients
  scripts/dev.mjs         Dual-process dev launcher
  style.css               Config editor styles
  app.css                 Desktop window frame, topbar, conversion & settings page styles, light/dark themes
public/
  defaults/               Source default templates (singbox-1.15.json, ios-default.conf)
  client-icons/           Client icon assets and license notes
tests/                    Node built-in test suites (*.test.mjs)
```

## Architecture & Frontend Conventions

- **Markup-string Vue architecture**: Vue is used as a thin rendering shell (`StudioShell.vue` + `StudioMarkup.js`). Views in `src/studio/views/*.js` and `src/studio/app.js` return HTML strings rather than Vue SFCs. Calling `layout.render()` updates `state.viewMarkup` and increments `state.viewVersion`.
- **Always escape dynamic HTML**: Wrap all interpolated user data, filenames, errors, and attribute values in `esc()` from `src/studio/helpers.js`.
- **Module wiring in `useStudio.js`**: Feature modules take shared object references wired with `Object.assign(...)` in a specific order. Keep factories pure per `useStudio()` instance—do not introduce module-level mutable workspace state (verified by `tests/studio.test.mjs`).
- **Event delegation**: Wire new interactive controls via `data-action="..."` (handled in `src/studio/actions/*.js` or `src/studio/app.js`), `data-page="..."`, or `data-bind="..."` (handled in `src/studio/fields.js`). `#modal` attaches the same click/input/change listeners in `useStudio.js`.
- **Post-render DOM hooks**: `onUpdated()` in `useStudio.js` re-binds collapsible entry editors, code editors, drag-and-drop, popover dropdowns, scroll restoration, and FLIP animations after each render.
- **State mutation & undo**: Persist project changes through `session.save()` (which records an undo checkpoint, strips secrets before `localStorage` write, schedules preview compilation, and refreshes the conversion link). Group continuous text input edits with `session.inEditGroup()`.
- **Styling**: Use plain CSS in `src/style.css` and `src/app.css`, supporting both light and dark themes via `document.documentElement.dataset.theme`. Reuse icons from `src/studio/lucide.js`.

## Domain & Compiler Invariants

- **Six supported clients only**: `mihomo`, `singbox`, `loon`, `quantumultx`, `shadowrocket`, `xray` (there is no `surge` client; `shadowrocket` uses SubConverter `target=surge&ver=4` internally).
- **Client format boundaries**:
  - `isObjectConfig(client)` distinguishes object configs (`mihomo`, `singbox`, `xray`) from INI `.conf` clients (`loon`, `quantumultx`, `shadowrocket`).
  - `singbox` targets **1.15**: do not emit `stack` on TUN inbounds; preserve native route anchors (`sniff`, `resolve`) and separate DNS servers/rules.
  - `mihomo` rulesets use `.mrs`/`.yaml`/`.yml`/`.list`/`.txt`; `singbox` uses `.srs`/`.json`; iOS clients use `.list`. Never rename extensions to disguise an incompatible ruleset format.
  - `xray` has no SubConverter "backend default" mode and no URL-scheme import (downloads JSON directly). SubConverter node conversion uses the Clash target adapted via `clashToXray()`.
  - `MITM` features apply only where `CLIENTS[id].mitm` is `true` (`loon`, `quantumultx`, `shadowrocket`).
- **Non-destructive entry toggles**: Disabled rules, groups, balancers, DNS rows, native extensions, inbounds, and MITM items remain in project state via `entryEnabled` (keyed with `entryStateKey()`) and are filtered out by `activeClientConfig()` during compilation.
- **Schemas power both compiler and editor**: When adding/changing client config fields or sections, keep `src/shared/model.js`, `src/shared/config-schema.js`, `src/shared/schemas/*`, `src/server/compiler.mjs` (or `xray.mjs`), and `src/studio/views/*` in sync so section previews, validation, and editor autocompletion agree.

## Security & Privacy Requirements

- **Secret stripping (`stripSecrets`)**: `localStorage` (`subscription-studio-v1`), ordinary project backups, and `publicTemplate()` MUST strip subscription URLs, fetched/imported nodes, `advanced`, `sectionOverrides`, `nativeExtensions`, secret-containing `nativeExtensionEntries`, `panel.secret`, inbound usernames/passwords, MITM `p12`/`passphrase`, and Quantumult X `nativeIni` server/credential lines. Whenever you add a new credential or sensitive field to `model.js`, update both `stripSecrets()` and `validateProject()` and add test coverage.
- **Server request safety (`src/server/server.mjs`)**:
  - Preserve same-origin / `Sec-Fetch-Site: cross-site` rejection and `application/json` checks on `/api/*`.
  - Preserve `validRaw()` HTTPS + allowlisted `REPOS` checks for remote ruleset fetching.
  - Preserve the 12 MB payload cap (`MAX`), `AbortSignal.timeout`, and `dist/` path-traversal containment.
  - Preserve atomic `0o600` writes for `.runtime/published.json` and 32-char token validation (`validToken`).
- **Prototype pollution**: Keep `__proto__`, `prototype`, and `constructor` guards in `deepMerge()` (`src/server/compiler.mjs`) and `setPath()` (`src/studio/session.js`).

## Testing & Verification

Run `pnpm test` after every change. Tests use `node:test` and `node:assert/strict` with ephemeral `createServer()` instances (port `0`) and mocked `globalThis.fetch`—no live network or SubConverter instance is required.

- `tests/compiler.test.mjs` — compilation for all clients/presets, `activeClientConfig`, `deepMerge`, custom rules, section previews/overrides, MITM migration.
- `tests/schema.test.mjs` — `editorCompletion`, `schemaAt`, Xray presets/compilation/secrets, visualized schema fields.
- `tests/server.test.mjs` — HTTP API endpoints, ruleset allowlist, SubConverter fallback, publish/revoke, conversion links, editor validation.
- `tests/conversion.test.mjs` — backend links, client import URLs, subscription stats/dates, preferences & `stripSecrets`.
- `tests/studio.test.mjs` — studio state isolation, encrypted backups, template install/reset, edit history & undo.

When changing frontend code, CSS, or Vite config, also run `pnpm build` to verify the production bundle compiles cleanly.
