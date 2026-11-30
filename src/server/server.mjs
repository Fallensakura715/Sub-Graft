import http from 'node:http';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import YAML from 'yaml';
import {
  compile,
  extractConfigSection,
  validateConfigSection,
  parseNodes,
  parseJsonc,
  clashToSingbox,
  sources,
  validateConfigText,
  validateConf,
  customRules,
} from './compiler.mjs';
import { listRepository } from './repositories.mjs';
import { REPOS, CLIENTS, SUBSCRIPTION_ALL_ID, activeClientConfig } from '../shared/model.js';
import { createPreset, userDefaultSummary } from './presets.mjs';
import { isObjectConfig } from '../shared/config-schema.js';
import { clashToXray, isXrayNode } from './xray.mjs';
import { syncSectionToConfig } from './section-sync.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX = 12 * 1024 * 1024;
const CACHE_TTL_MS = 300000;
const MAX_CACHE_ENTRIES = 200;
const DEFAULT_MAX_PUBLISHED = 500;
const DEFAULT_PUBLISHED_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const cache = new Map();

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at >= CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function setCached(key, value) {
  const now = Date.now();
  for (const [k, v] of cache) {
    if (now - v.at >= CACHE_TTL_MS) cache.delete(k);
  }
  cache.delete(key);
  cache.set(key, { at: now, value });
  while (cache.size > MAX_CACHE_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }
}

async function fetchText(url, options = {}) {
  const { onResponse, ...fetchOptions } = options;
  const response = await fetch(url, { signal: AbortSignal.timeout(35000), ...fetchOptions });
  onResponse?.(response);
  if (!response.ok) throw Error('远端返回 HTTP ' + response.status);
  if (+(response.headers.get('content-length') || 0) > MAX) throw Error('远端文件超过 12 MB');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX) throw Error('远端文件超过 12 MB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function validRaw(url, iosNative = false) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw Error('规则集地址须为 HTTPS');
  if (iosNative && ['raw.githubusercontent.com', 'ddgksf2013.top'].includes(u.hostname)) return u.toString();
  if (u.hostname !== 'raw.githubusercontent.com') throw Error('仅允许已配置 GitHub 仓库中的原始规则地址');
  const ok = REPOS.some((r) => u.pathname.startsWith('/' + r.owner + '/' + r.repo + '/' + r.branch + '/' + r.prefix));
  if (!ok) throw Error('规则集不属于已配置仓库');
  return u.toString();
}

async function body(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    length += buf.length;
    if (length > MAX) throw Error('请求超过 12 MB');
    chunks.push(buf);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function json(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}

async function compileRequest(data) {
  const resolvedRules = {};
  if (!isObjectConfig(data.client)) {
    const pending = sources(activeClientConfig(data.config)).filter(
      (f) => !(data.client === 'quantumultx' && f.iosNative),
    );
    await Promise.all(
      pending.map(async (f) => {
        const safe = validRaw(f.url, !!f.iosNative);
        const key = 'raw:' + safe;
        const cached = getCached(key);
        if (cached !== null) {
          resolvedRules[f.url] = cached;
          return;
        }
        const value = await fetchText(safe);
        setCached(key, value);
        resolvedRules[f.url] = value;
      }),
    );
  }
  const mode = data.mode || 'template';
  const remoteSubscriptions = mode === 'full' && CLIENTS[data.client]?.remoteSubscriptions
    ? subscriptionSources(data)
    : [];
  const result = compile(data.config, data.client, { mode, resolvedRules, remoteSubscriptions });
  if (data.configText !== undefined) {
    const checked = validateConfigText(data.client, String(data.configText));
    result.errors = [...result.errors, ...checked.errors];
    result.errorDetails = [
      ...(result.errorDetails || []),
      ...checked.errors.map((message) => ({ message, section: 'preview' })),
    ];
    if (!result.errors.length) result.text = String(data.configText).trimEnd() + '\n';
  }
  return result;
}

async function compileSectionRequest(data) {
  const result = await compileRequest({ ...data, mode: data.config?.nodes?.length ? 'full' : 'template' });
  return extractConfigSection(result, data.client, String(data.section || ''));
}

function mergeTaggedNodes(entries) {
  const byContent = new Map();
  for (const { subId, nodes } of entries) {
    for (const raw of nodes || []) {
      const { _subId, _subIds, ...clean } = raw && typeof raw === 'object' ? raw : {};
      const fp = JSON.stringify(clean);
      const ids = Array.isArray(raw?._subIds) && raw._subIds.length
        ? raw._subIds
        : subId
          ? [subId]
          : [];
      const prev = byContent.get(fp);
      if (prev) {
        if (ids.length) prev._subIds = [...new Set([...(prev._subIds || []), ...ids])];
      } else {
        byContent.set(fp, ids.length ? { ...clean, _subIds: [...new Set(ids)] } : clean);
      }
    }
  }
  return [...byContent.values()];
}

function needsPerSourceConvert(data) {
  if (!Array.isArray(data.sources) || data.sources.length <= 1) return false;
  const groups = data.config?.groups;
  if (!Array.isArray(groups)) return false;
  return groups.some((g) => {
    const subs = Array.isArray(g?.includeSubscriptions) ? g.includeSubscriptions : [];
    return subs.some((id) => id && id !== SUBSCRIPTION_ALL_ID);
  });
}

async function convertBatch(client, backend, urls) {
  const targets = { mihomo: 'clash', singbox: 'singbox', loon: 'loon', quantumultx: 'quanx', shadowrocket: 'surge' };
  let nodes, warnings = [], subscriptionInfo = [];
  async function request(target) {
    const url = new URL(backend.toString());
    url.pathname = url.pathname.replace(/\/$/, '') + '/sub';
    url.search = '';
    url.searchParams.set('target', target);
    url.searchParams.set('url', urls.join('|'));
    url.searchParams.set('list', 'true');
    url.searchParams.set('emoji', 'false');
    if (target === 'surge') url.searchParams.set('ver', '4');
    return fetchText(url, {
      onResponse(response) {
        const raw = response.headers.get('subscription-userinfo');
        if (raw) {
          const info = {};
          for (const part of raw.split(';')) {
            const [key, value] = part.trim().split('=');
            if (['upload', 'download', 'total', 'expire'].includes(key) && Number.isFinite(Number(value))) {
              info[key] = Number(value);
            }
          }
          subscriptionInfo = [info];
        }
      },
    });
  }
  if (client === 'singbox') {
    try {
      nodes = parseNodes(await request('singbox'), 'singbox');
    } catch {
      nodes = clashToSingbox(parseNodes(await request('clash'), 'mihomo'));
      warnings.push('当前后端未返回原生 sing-box 节点，使用兼容适配器；不支持的协议会阻止导出。');
    }
  } else if (client === 'xray') {
    nodes = clashToXray(parseNodes(await request('clash'), 'mihomo'));
  } else {
    nodes = parseNodes(await request(targets[client]), client);
  }
  if (!nodes.length) throw Error('后端没有返回节点');
  return { nodes, warnings, subscriptionInfo };
}

async function convert(data) {
  if (!CLIENTS[data.client]) throw Error('未知客户端');
  const backend = new URL(data.backend || 'http://127.0.0.1:25500');
  if (!['http:', 'https:'].includes(backend.protocol) || backend.username || backend.password) {
    throw Error('后端地址必须是 HTTP(S)');
  }
  const hasSources = Array.isArray(data.sources) && data.sources.length > 0;
  const urls = hasSources
    ? data.sources.map((s) => s?.url).filter(Boolean)
    : Array.isArray(data.urls)
      ? data.urls
      : [];
  if (!urls.length) throw Error('请先添加订阅地址');
  for (const value of urls) {
    if (!['http:', 'https:'].includes(new URL(value).protocol)) throw Error('订阅地址必须是 HTTP(S)');
  }
  if (hasSources && needsPerSourceConvert(data)) {
    const perSource = await Promise.all(
      data.sources
        .filter((s) => s?.url)
        .map(async (src) => {
          const res = await convertBatch(data.client, backend, [src.url]);
          return { subId: src.id, ...res };
        }),
    );
    const nodes = mergeTaggedNodes(perSource);
    const warnings = [...new Set(perSource.flatMap((r) => r.warnings || []))];
    const subscriptionInfo = perSource.flatMap((r) => r.subscriptionInfo || []);
    return { nodes, warnings, subscriptionInfo };
  }
  const res = await convertBatch(data.client, backend, urls);
  if (hasSources && data.sources.length === 1 && data.sources[0]?.id) {
    res.nodes = mergeTaggedNodes([{ subId: data.sources[0].id, nodes: res.nodes }]);
  }
  return res;
}

function validateConversion(data) {
  if (!CLIENTS[data.client]) throw Error('未知客户端');
  const backend = new URL(data.backend || 'http://127.0.0.1:25500');
  if (!['http:', 'https:'].includes(backend.protocol) || backend.username || backend.password) {
    throw Error('后端地址必须是 HTTP(S)');
  }
  if (!Array.isArray(data.urls)) throw Error('订阅链接必须是列表');
  for (const value of data.urls) {
    if (!['http:', 'https:'].includes(new URL(value).protocol)) throw Error('订阅地址必须是 HTTP(S)');
  }
  if (data.sources !== undefined) {
    if (!Array.isArray(data.sources)) throw Error('订阅来源必须是列表');
    for (const src of data.sources) {
      if (!src || typeof src !== 'object' || !src.url) throw Error('订阅来源缺少地址');
      if (!['http:', 'https:'].includes(new URL(src.url).protocol)) throw Error('订阅地址必须是 HTTP(S)');
    }
  }
  if (!data.config || typeof data.config !== 'object') throw Error('缺少客户端配置');
}

function subscriptionSources(data) {
  const list = Array.isArray(data.sources) && data.sources.length
    ? data.sources
    : (Array.isArray(data.urls) ? data.urls : []).map((url) => ({ url }));
  return list.map((source) => {
    if (!source?.url) throw Error('订阅来源缺少地址');
    const address = new URL(source.url);
    if (!['http:', 'https:'].includes(address.protocol)) {
      throw Error('订阅地址必须是 HTTP(S)');
    }
    return { id: source.id, url: address.href.replaceAll(',', '%2C') };
  });
}

async function conversionPreview(data) {
  validateConversion(data);
  if (data.backendDefault && data.client !== 'xray') {
    if (!data.urls.length) throw Error('后端默认模式需要订阅链接，请先添加订阅或选择一个模板');
    const url = new URL(data.backend);
    url.pathname = url.pathname.replace(/\/$/, '') + '/sub';
    url.search = '';
    const targets = { mihomo: 'clash', singbox: 'singbox', loon: 'loon', quantumultx: 'quanx', shadowrocket: 'surge' };
    url.searchParams.set('target', targets[data.client]);
    url.searchParams.set('url', data.urls.join('|'));
    url.searchParams.set('emoji', 'true');
    if (data.client === 'shadowrocket') url.searchParams.set('ver', '4');
    return { text: await fetchText(url), extension: CLIENTS[data.client].ext, errors: [] };
  }
  const config = structuredClone(data.config);
  if (data.urls.length && !CLIENTS[data.client].remoteSubscriptions) {
    const result = await convert(data);
    config.nodes = result.nodes;
    config.nodeWarnings = result.warnings;
  }
  return compileRequest({ client: data.client, config, mode: 'full', urls: data.urls, sources: data.sources });
}

function validToken(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value);
}

async function loadPublished(file) {
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    return new Map(Array.isArray(data) ? data : []);
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }
}

async function savePublished(file, snapshot) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomBytes(6).toString('hex') + '.tmp';
  await writeFile(temp, snapshot, { encoding: 'utf8', mode: 0o600 });
  await rename(temp, file);
}

function isEntryExpired(entry, ttlMs, now) {
  if (!ttlMs || ttlMs <= 0) return false;
  const ts = Date.parse(entry?.updatedAt || '');
  return Number.isFinite(ts) && now - ts > ttlMs;
}

function prunePublished(store, { maxPublished, publishedTtlMs, keepToken } = {}) {
  const now = Date.now();
  let changed = false;
  if (publishedTtlMs > 0) {
    for (const [token, entry] of store) {
      if (token !== keepToken && isEntryExpired(entry, publishedTtlMs, now)) {
        store.delete(token);
        changed = true;
      }
    }
  }
  if (maxPublished > 0 && store.size > maxPublished) {
    const ordered = [...store.entries()]
      .filter(([token]) => token !== keepToken)
      .sort((a, b) => (Date.parse(a[1]?.updatedAt || '') || 0) - (Date.parse(b[1]?.updatedAt || '') || 0));
    const excess = store.size - maxPublished;
    for (let idx = 0; idx < excess && idx < ordered.length; idx++) {
      store.delete(ordered[idx][0]);
      changed = true;
    }
  }
  return changed;
}

function publicBase(value, host, scheme = 'http') {
  const base = new URL(value || scheme + '://' + host);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash
  ) {
    throw Error('公开基础地址填写站点根地址，例如 https://config.example.com');
  }
  return base.origin;
}

export function createServer({
  publishedPath = path.join(root, '.runtime', 'published.json'),
  maxPublished = DEFAULT_MAX_PUBLISHED,
  publishedTtlMs = DEFAULT_PUBLISHED_TTL_MS,
} = {}) {
  let publishedPromise;
  let saveQueue = Promise.resolve();
  const published = () => (publishedPromise ??= loadPublished(publishedPath));
  const enqueueSave = (store) => {
    const snapshot = JSON.stringify([...store]);
    saveQueue = saveQueue.catch(() => {}).then(() => savePublished(publishedPath, snapshot));
    return saveQueue;
  };

  return http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
      const scheme = forwardedProto === 'https' ? 'https' : 'http';
      const url = new URL(req.url, scheme + '://' + host);

      const profile = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{32})$/);
      if (profile && req.method === 'GET') {
        const store = await published();
        const entry = store.get(profile[1]);
        if (!entry) return json(res, 404, { error: '订阅链接不存在或已撤销' });
        if (isEntryExpired(entry, publishedTtlMs, Date.now())) {
          store.delete(profile[1]);
          await enqueueSave(store);
          return json(res, 404, { error: '订阅链接不存在或已撤销' });
        }
        let text = entry.text;
        if (entry.kind === 'conversion') {
          const result = await conversionPreview(entry);
          if (result.errors.length) throw Error(result.errors.join('；'));
          text = result.text;
        }
        const type = entry.extension === 'json' ? 'application/json' : entry.extension === 'yaml' ? 'application/yaml' : 'text/plain';
        res.writeHead(200, {
          'Content-Type': type + '; charset=utf-8',
          'Cache-Control': 'no-store, max-age=0',
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline',
        });
        res.end(text);
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        const origin = req.headers.origin;
        if (origin && origin !== 'http://' + host && origin !== 'https://' + host) throw Error('拒绝跨站请求');
        if (req.headers['sec-fetch-site'] === 'cross-site') throw Error('拒绝跨站请求');

        if (req.method === 'GET' && url.pathname === '/api/health') {
          return json(res, 200, { ok: true, name: 'Subscription Studio' });
        }
        if (req.method === 'GET' && url.pathname === '/api/rules') {
          return json(
            res,
            200,
            await listRepository(
              url.searchParams.get('repo'),
              url.searchParams.has('folder') ? url.searchParams.get('folder') : undefined,
            ),
          );
        }
        if (req.method === 'GET' && url.pathname === '/api/default-template') {
          const client = url.searchParams.get('client');
          const mode = url.searchParams.get('mode');
          if (!CLIENTS[client]) throw Error('未知客户端');
          return json(res, 200, { config: createPreset(client, mode), summary: userDefaultSummary() });
        }
        if (req.method === 'POST') {
          if (!String(req.headers['content-type']).startsWith('application/json')) throw Error('仅接受 JSON 请求');
          const data = await body(req);

          if (url.pathname === '/api/validate-editor') {
            if (!CLIENTS[data.client]) throw Error('未知客户端');
            let errors = [];
            if (data.scope === 'section-preview') {
              errors = validateConfigSection(data.client, String(data.section || ''), String(data.text || '')).errors;
            } else if (data.scope === 'rule') {
              try {
                customRules({ name: '自定义配置', values: String(data.text || '') }, data.client);
              } catch (error) {
                errors = [error.message];
              }
            } else if (data.scope === 'dns-rule') {
              try {
                const value = parseJsonc(String(data.text || ''));
                if (
                  !(Array.isArray(value)
                    ? value.every((item) => item && typeof item === 'object' && !Array.isArray(item))
                    : value && typeof value === 'object' && !Array.isArray(value))
                ) {
                  throw Error('JSON DNS 规则须为对象或对象数组');
                }
              } catch (error) {
                errors = [error.message];
              }
            } else if (data.scope === 'fragment') {
              const text = String(data.text || '').trim();
              try {
                if (!text) throw Error('配置片段不能为空');
                if (isObjectConfig(data.client)) {
                  const value = data.client === 'mihomo' ? YAML.parse(text) : parseJsonc(text);
                  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('配置片段必须是对象');
                } else {
                  validateConf(text);
                }
              } catch (error) {
                errors = [error.message];
              }
            } else {
              errors = validateConfigText(data.client, String(data.text || '')).errors;
            }
            return json(res, 200, { errors });
          }

          if (url.pathname === '/api/compile') return json(res, 200, await compileRequest(data));
          if (url.pathname === '/api/compile-section') return json(res, 200, await compileSectionRequest(data));
          if (url.pathname === '/api/apply-section') {
            if (!CLIENTS[data.client]) throw Error('未知客户端');
            if (!data.config || typeof data.config !== 'object') throw Error('缺少客户端配置');
            return json(
              res,
              200,
              syncSectionToConfig(data.client, String(data.section || ''), String(data.text || ''), data.config),
            );
          }
          if (url.pathname === '/api/conversion-preview') return json(res, 200, await conversionPreview(data));

          if (url.pathname === '/api/conversion-link') {
            validateConversion(data);
            if (!data.urls.length && !data.config.nodes?.length && data.client !== 'xray') {
              throw Error('请先添加订阅或导入节点');
            }
            if (!data.urls.length && !data.config.nodes?.length && data.client === 'xray') {
              const result = await compileRequest({ client: data.client, config: data.config, mode: 'full' });
              if (result.errors.length) throw Error(result.errors.join('；'));
              if (!(result.config?.outbounds || []).some(isXrayNode)) {
                throw Error('请先添加订阅或导入节点');
              }
            }
            const token = validToken(data.token) ? data.token : randomBytes(24).toString('base64url');
            const base = publicBase(data.baseUrl, host, scheme);
            const store = await published();
            const existing = store.get(token);
            const nextPayload = {
              kind: 'conversion',
              client: data.client,
              extension: CLIENTS[data.client].ext,
              backend: data.backend,
              urls: data.urls,
              ...(Array.isArray(data.sources) ? { sources: data.sources } : {}),
              config: data.config,
            };
            const unchanged =
              existing &&
              existing.kind === 'conversion' &&
              existing.client === nextPayload.client &&
              existing.backend === nextPayload.backend &&
              JSON.stringify(existing.urls) === JSON.stringify(nextPayload.urls) &&
              JSON.stringify(existing.sources) === JSON.stringify(nextPayload.sources) &&
              JSON.stringify(existing.config) === JSON.stringify(nextPayload.config);
            if (!unchanged) {
              store.set(token, {
                ...nextPayload,
                updatedAt: new Date().toISOString(),
              });
              prunePublished(store, { maxPublished, publishedTtlMs, keepToken: token });
              await enqueueSave(store);
            }
            return json(res, 200, { url: base + '/s/' + token, token });
          }

          if (url.pathname === '/api/convert') return json(res, 200, await convert(data));
          if (url.pathname === '/api/parse-nodes') {
            return json(res, 200, { nodes: parseNodes(data.text, data.client), warnings: [] });
          }
          if (url.pathname === '/api/backend-check') {
            const backend = new URL(data.backend);
            if (!['http:', 'https:'].includes(backend.protocol) || backend.username || backend.password) {
              throw Error('后端地址必须是 HTTP(S)');
            }
            backend.pathname = backend.pathname.replace(/\/$/, '') + '/version';
            return json(res, 200, { version: (await fetchText(backend)).slice(0, 300) });
          }
          if (url.pathname === '/api/publish') {
            const result = await compileRequest({ ...data, mode: 'full' });
            if (result.errors.length) throw Error('配置无法发布：' + result.errors.join('；'));
            const token = validToken(data.token) ? data.token : randomBytes(24).toString('base64url');
            const base = publicBase(data.baseUrl, host, scheme);
            const store = await published();
            const updatedAt = new Date().toISOString();
            store.set(token, {
              client: data.client,
              extension: result.extension,
              text: result.text,
              updatedAt,
            });
            prunePublished(store, { maxPublished, publishedTtlMs, keepToken: token });
            await enqueueSave(store);
            return json(res, 200, { url: base + '/s/' + token, updatedAt });
          }
          if (url.pathname === '/api/publish/revoke') {
            if (!validToken(data.token)) throw Error('订阅令牌无效');
            const store = await published();
            const removed = store.delete(data.token);
            if (removed) await enqueueSave(store);
            return json(res, 200, { revoked: removed });
          }
        }
        return json(res, 404, { error: '接口不存在' });
      }

      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: '不支持该请求' });
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
      const staticRoot = path.join(root, 'dist');
      const file = path.resolve(staticRoot, rel);
      if (!file.startsWith(staticRoot + path.sep)) return json(res, 403, { error: '无效路径' });
      const types = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
      };
      const content = await readFile(file);
      const isHashedAsset = url.pathname.startsWith('/assets/');
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        ...(isHashedAsset ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {}),
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      json(res, error.code === 'ENOENT' ? 404 : 400, {
        error: error.code === 'ENOENT' ? '文件不存在' : error.message,
      });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3210);
  const host = process.env.HOST || '127.0.0.1';
  createServer().listen(port, host, () => console.log('Subscription Studio: http://' + host + ':' + port));
}
