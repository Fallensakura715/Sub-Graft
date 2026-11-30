import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import YAML from 'yaml';
import {
  compile,
  validate,
  extractConfigSection,
  validateConfigSection,
  parseJsonc,
  sources,
  validateConfigText,
  validateConf,
  customRules,
} from './compiler.mjs';
import { listRepository } from './repositories.mjs';
import { REPOS, CLIENTS, activeClientConfig } from '../shared/model.js';
import { createPreset } from './presets.mjs';
import { isObjectConfig } from '../shared/config-schema.js';
import { upstreamRequest } from './upstream.mjs';
import { normalizeSources, parseUpstream, userinfoHeader } from './subscriptions.mjs';
import { createPublications, publicationOptions, secretsEqual, validToken } from './publications.mjs';
import { syncSectionToConfig } from './section-sync.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX = 12 * 1024 * 1024;
const CACHE_TTL_MS = 300000;
const MAX_CACHE_ENTRIES = 200;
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
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error', ...options });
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
  if (req.body !== undefined) {
    const value = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (Buffer.byteLength(JSON.stringify(value)) > MAX) throw Error('请求超过 12 MB');
    return value;
  }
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
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(value));
}

async function compileRequest(data, options) {
  if (data.structuralOnly) {
    for (const file of sources(activeClientConfig(data.config))) validRaw(file.url, !!file.iosNative);
    return validate(data.config, data.client, 'template');
  }
  const resolvedRules = {};
  if (!isObjectConfig(data.client)) {
    const pending = sources(activeClientConfig(data.config)).filter(
      (f) => !(data.client === 'quantumultx' && f.iosNative),
    );
    if (options?.publicMode && pending.length > 24) throw Error('远程规则集数量超过上限');
    const signal = AbortSignal.timeout(8000);
    const concurrency = options?.concurrency || 3;
    for (let i = 0; i < pending.length; i += concurrency) {
      await Promise.all(pending.slice(i, i + concurrency).map(async (f) => {
        const safe = validRaw(f.url, !!f.iosNative);
        const key = 'raw:' + safe;
        const cached = getCached(key);
        if (cached !== null) {
          resolvedRules[f.url] = cached;
          return;
        }
        let value;
        if (options?.publicMode) {
          const response = await upstreamRequest(safe, {
            policy: options.policy, signal, redirectLimit: 0, maxBytes: options.upstreamBytes,
          });
          if (response.status !== 200) throw Error('远程规则集加载失败');
          value = response.text;
        } else value = await fetchText(safe, { signal });
        setCached(key, value);
        resolvedRules[f.url] = value;
      }));
    }
  }
  const mode = data.mode || 'template';
  const remoteSubscriptions = mode === 'full' && CLIENTS[data.client]?.mitm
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

async function compileSectionRequest(data, options) {
  const result = await compileRequest({ ...data, mode: data.config?.nodes?.length ? 'full' : 'template' }, options);
  return extractConfigSection(result, data.client, String(data.section || ''));
}

function subscriptionSources(data) {
  return Array.isArray(data.sources) ? data.sources : [];
}

export function createHandler(options = publicationOptions()) {
  const publications = createPublications(options, (data) => compileRequest(data, options));
  const handler = async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const scheme = req.socket?.encrypted || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
      const url = new URL(req.url, scheme + '://' + host);
      const publicUrl = options.publicUrl || url.origin;
      let ip = process.env.VERCEL === '1'
        ? String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0]
        : req.socket?.remoteAddress || 'local';
      const profile = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{32})$/);
      const trustedProxy = secretsEqual(req.headers['x-studio-proxy'], options.proxySecret);
      const viaProxy = url.pathname === '/api/pull' && trustedProxy;
      if (trustedProxy) ip = String(req.headers['x-studio-client-ip'] || ip);
      if ((profile || viaProxy) && req.method === 'GET') {
        const token = viaProxy ? req.headers['x-studio-read'] : profile?.[1];
        if (!validToken(token) || (options.proxySecret && !viaProxy)) return json(res, 404, { error: '订阅链接不存在或已撤销' });
        const artifact = await publications.pull(token, ip);
        const type = { json: 'application/json', yaml: 'application/yaml', conf: 'text/plain' }[artifact.extension];
        const info = userinfoHeader(artifact.info);
        res.writeHead(200, {
          'Content-Type': type + '; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline',
          'Referrer-Policy': 'no-referrer',
          ...(info && { 'Subscription-Userinfo': info }),
        });
        return res.end(artifact.text);
      }

      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'GET' && url.pathname === '/api/cleanup' &&
            secretsEqual(req.headers.authorization, options.cronSecret && 'Bearer ' + options.cronSecret)) {
          return json(res, 200, await publications.cleanup());
        }
        const origin = req.headers.origin;
        const trustedOrigin = Boolean(origin && options.allowedOrigins.includes(origin));
        if (!trustedOrigin && ((origin && origin !== 'http://' + host && origin !== 'https://' + host && origin !== publicUrl) || req.headers['sec-fetch-site'] === 'cross-site')) {
          return json(res, 403, { error: '拒绝跨站请求' });
        }
        if (trustedOrigin) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Studio-Management, X-Studio-Browser');
          res.setHeader('Vary', 'Origin');
          if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
        }
        if (req.method === 'GET' && url.pathname === '/api/health') {
          return json(res, 200, {
            ok: true, name: 'Subscription Studio', version: 2, publicUrl,
            database: options.driver, refreshSeconds: options.refreshMs / 1000,
            unusedDays: options.unusedMs / 86400000, neverPulledDays: options.unbuiltMs / 86400000,
            maxSources: options.maxSources, maxPublicationsPerBrowser: options.maxPerOwner,
            requestsPerLinkMinute: options.publicMode ? options.readsPerLink : null,
            storage: ['default', ...(options.allowUserStorage ? ['s3', 'postgres'] : [])],
            defaultStorage: options.defaultStorage.type === 'default' ? options.driver : options.defaultStorage.type,
            separateDefaultDatabase: options.defaultStorage.type === 'postgres',
            turnstileSiteKey: options.turnstileSiteKey || '',
          });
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
          const mode = url.searchParams.get('mode') || 'simple';
          if (!Object.hasOwn(CLIENTS, client)) throw Error('未知客户端');
          return json(res, 200, { config: createPreset(client, mode) });
        }
        if (req.method === 'POST') {
          if (String(req.headers['content-type']).split(';')[0].trim().toLowerCase() !== 'application/json') throw Error('仅接受 JSON 请求');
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

          if (url.pathname === '/api/compile') {
            await publications.chargeApi(ip);
            if (data.sources) data.sources = normalizeSources(data.sources, options);
            return json(res, 200, await compileRequest(data, options));
          }
          if (url.pathname === '/api/compile-section') {
            await publications.chargeApi(ip);
            return json(res, 200, await compileSectionRequest(data, options));
          }
          if (url.pathname === '/api/apply-section') {
            if (!CLIENTS[data.client]) throw Error('未知客户端');
            if (!data.config || typeof data.config !== 'object') throw Error('缺少客户端配置');
            return json(
              res,
              200,
              syncSectionToConfig(data.client, String(data.section || ''), String(data.text || ''), data.config),
            );
          }
          if (url.pathname === '/api/preview') return json(res, 200, await publications.preview(data, ip));
          if (url.pathname === '/api/source') return json(res, 200, await publications.preview(data, ip, true));
          if (url.pathname === '/api/parse-nodes') {
            await publications.chargeApi(ip);
            if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
            if (typeof data.text !== 'string' || Buffer.byteLength(data.text) > options.maxConfigBytes) throw Error('节点正文超过大小限制');
            return json(res, 200, { nodes: await parseUpstream(data.text, data.client), warnings: [] });
          }
          const management = req.headers['x-studio-management'];
          if (url.pathname === '/api/publish') {
            const browser = req.headers['x-studio-browser'];
            const owner = createHash('sha256').update(validToken(browser) ? browser : ip).digest('hex');
            const result = await publications.publish(data, { management, owner, ip });
            return json(res, management === undefined ? 201 : 200, {
              ...result, ...(result.readToken && { url: publicUrl + '/s/' + result.readToken }),
            });
          }
          if (['/api/publish/revoke', '/api/publish/rotate', '/api/publish/status', '/api/publish/draft', '/api/publish/rotate-management'].includes(url.pathname)) {
            const action = url.pathname.split('/').at(-1);
            const result = await publications.manage(action, management, ip, data.readToken);
            return json(res, 200, { ...result, ...(result.readToken && { url: publicUrl + '/s/' + result.readToken }) });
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
          "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      const status = error.status || (error.code === 'ENOENT' ? 404 : error.code ? 503 : 400);
      if (status === 429 || status === 503) res.setHeader('Retry-After', '60');
      json(res, status, {
        error: status === 404 && !error.status ? '文件不存在'
          : status >= 500 && !error.status ? '服务暂不可用' : error.message,
      });
    }
  };
  return Object.assign(handler, { cleanup: publications.cleanup, close: publications.close });
}

export function createServer(overrides = {}) {
  const handler = createHandler({ ...publicationOptions(), ...overrides });
  const server = http.createServer(handler);
  server.on('close', () => { void handler.close(); });
  return Object.assign(server, { cleanup: handler.cleanup });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3210);
  const host = process.env.HOST || '127.0.0.1';
  const server = createServer();
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE'
      ? '端口 ' + port + ' 已被占用，请先停止占用该端口的服务再启动工坊。'
      : '工坊服务启动失败' + (error.code ? '（' + error.code + '）' : '。'));
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log('Subscription Studio: http://' + host + ':' + port);
    void server.cleanup().catch(() => console.error('发布存储初始化或清理失败'));
    const cleanup = setInterval(() => { void server.cleanup().catch(() => {}); }, 3600000);
    cleanup.unref();
    server.on('close', () => clearInterval(cleanup));
  });
}
