import { createHash } from 'node:crypto';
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
import { isObjectConfig } from '../shared/section-meta.js';
import { upstreamRequest } from './upstream.mjs';
import { normalizeSources, parseUpstream, userinfoHeader } from './subscriptions.mjs';
import { createPublications, secretsEqual, serviceError, validToken } from './publications.mjs';
import { syncSectionToConfig } from './section-sync.mjs';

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
  if (!response.body) return '';
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX) throw Error('远端文件超过 12 MB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function validRaw(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw Error('规则集地址无效');
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw Error('规则集地址须为 HTTPS');
  if (u.search || u.hash) throw Error('规则集地址不支持查询参数或片段');
  if (u.hostname !== 'raw.githubusercontent.com') throw Error('仅允许已配置 GitHub 仓库中的原始规则地址');
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(u.pathname);
  } catch {
    throw Error('规则集地址无效');
  }
  if (decodedPath.split('/').some((part) => part === '..' || part === '.') || decodedPath.includes('\\')) {
    throw Error('规则集不属于已配置仓库');
  }
  const ok = [
    '/privacy-protection-tools/anti-ad.github.io/master/docs/mihomo.mrs',
    '/privacy-protection-tools/anti-ad.github.io/master/docs/anti-ad-sing-box.srs',
    '/DustinWin/ruleset_geodata/mihomo-ruleset/fakeip-filter.mrs',
    '/DustinWin/ruleset_geodata/sing-box-ruleset/fakeip-filter.srs',
  ].includes(u.pathname) || REPOS.some((r) => u.pathname.startsWith('/' + r.owner + '/' + r.repo + '/' + r.branch + '/' + r.prefix));
  if (!ok) throw Error('规则集不属于已配置仓库');
  return u.toString();
}

function parseJsonBody(raw) {
  let value;
  try {
    value = JSON.parse(raw || '{}');
  } catch {
    throw Error('请求正文不是有效的 JSON');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('请求正文须为 JSON 对象');
  return value;
}

async function body(req) {
  if (req.body !== undefined) {
    const value = typeof req.body === 'string' ? parseJsonBody(req.body) : req.body;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('请求正文须为 JSON 对象');
    if (Buffer.byteLength(JSON.stringify(value)) > MAX) throw serviceError(413, '请求超过 12 MB');
    return value;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    length += buf.length;
    if (length > MAX) throw serviceError(413, '请求超过 12 MB');
    chunks.push(buf);
  }
  return parseJsonBody(Buffer.concat(chunks).toString('utf8'));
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
  if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
  if (!data.config || typeof data.config !== 'object' || Array.isArray(data.config)) throw Error('缺少客户端配置');
  if (data.structuralOnly) {
    for (const file of sources(activeClientConfig(data.config))) validRaw(file.url);
    return validate(data.config, data.client, 'template');
  }
  const resolvedRules = {};
  if (!isObjectConfig(data.client)) {
    const pending = sources(activeClientConfig(data.config));
    if (options?.publicMode && pending.length > 24) throw Error('远程规则集数量超过上限');
    const signal = AbortSignal.timeout(8000);
    const concurrency = options?.concurrency || 3;
    for (let i = 0; i < pending.length; i += concurrency) {
      await Promise.all(pending.slice(i, i + concurrency).map(async (f) => {
        const safe = validRaw(f.url);
        const key = 'raw:' + safe;
        const cached = getCached(key);
        if (cached !== null) {
          resolvedRules[f.url] = cached;
          return;
        }
        let value;
        if (options?.publicMode) {
          const response = await (options.request || upstreamRequest)(safe, {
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
  const mode = data.mode === 'full' ? 'full' : 'template';
  const remoteSubscriptions = mode === 'full' && CLIENTS[data.client].remoteSubscriptions === true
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
  if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
  const sources = sectionSources(data, options);
  const mode = data.config?.nodes?.length || sources.length ? 'full' : 'template';
  const result = await compileRequest({ ...data, sources, mode }, options);
  return extractConfigSection(result, data.client, String(data.section || ''));
}

function sectionSources(data, options) {
  return data.sources && data.section === 'groups' && CLIENTS[data.client].remoteSubscriptions
    ? normalizeSources(data.sources, options)
    : [];
}

function subscriptionSources(data) {
  return Array.isArray(data.sources) ? data.sources : [];
}

export function createHandler(options) {
  const publications = createPublications(options, (data) => compileRequest(data, options));
  const handler = async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1';
      const scheme = req.socket?.encrypted || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
      const url = new URL(req.url, scheme + '://' + host);
      const publicUrl = options.publicUrl || url.origin;
      const ip = options.clientIp?.(req) || req.socket?.remoteAddress || 'local';
      const profile = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{32})$/);
      if (url.pathname.startsWith('/s/') && req.method === 'GET') {
        if (!profile) return json(res, 404, { error: '订阅链接不存在或已撤销' });
        const artifact = await publications.pull(profile[1], ip);
        const artifactTypes = { json: 'application/json', yaml: 'application/yaml', conf: 'text/plain' };
        const type = Object.hasOwn(artifactTypes, artifact.extension) ? artifactTypes[artifact.extension] : 'text/plain';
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
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-SubGraft-Management, X-SubGraft-Browser');
          res.setHeader('Vary', 'Origin');
          if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
        }
        if (req.method === 'GET' && url.pathname === '/api/health') {
          return json(res, 200, {
            ok: true, name: 'SubGraft', version: 2, publicUrl,
            database: options.driver, refreshSeconds: options.refreshMs / 1000,
            unusedDays: options.unusedMs / 86400000, neverPulledDays: options.unbuiltMs / 86400000,
            maxSources: options.maxSources, maxPublicationsPerBrowser: options.maxPerOwner,
            requestsPerLinkMinute: options.protection?.requestsPerLinkMinute ?? null,
            storage: ['default', ...(options.allowUserStorage ? ['s3', 'postgres'] : [])],
            defaultStorage: options.defaultStorage.type === 'default' ? options.driver : options.defaultStorage.type,
            separateDefaultDatabase: options.defaultStorage.type === 'postgres',
            turnstileSiteKey: options.protection?.turnstileSiteKey || '',
          });
        }
        if (req.method === 'GET' && url.pathname === '/api/rules') {
          await publications.chargeApi(ip);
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
          await publications.chargeApi(ip);
          const client = url.searchParams.get('client');
          const mode = url.searchParams.get('mode') || 'simple';
          if (!Object.hasOwn(CLIENTS, client)) throw Error('未知客户端');
          return json(res, 200, { config: createPreset(client, mode) });
        }
        if (req.method === 'POST') {
          if (String(req.headers['content-type']).split(';')[0].trim().toLowerCase() !== 'application/json') throw Error('仅接受 JSON 请求');
          const data = await body(req);

          if (url.pathname === '/api/verify' && options.protection?.verifyChallenge) {
            return json(res, 200, await publications.verifyBrowser(data, ip, req.headers['x-subgraft-browser']));
          }

          if (url.pathname === '/api/validate-editor') {
            await publications.chargeApi(ip);
            if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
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
            if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
            if (data.sources) data.sources = normalizeSources(data.sources, options);
            return json(res, 200, await compileRequest(data, options));
          }
          if (url.pathname === '/api/compile-section') {
            await publications.chargeApi(ip);
            return json(res, 200, await compileSectionRequest(data, options));
          }
          if (url.pathname === '/api/apply-section') {
            await publications.chargeApi(ip);
            if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
            if (!data.config || typeof data.config !== 'object' || Array.isArray(data.config)) throw Error('缺少客户端配置');
            return json(
              res,
              200,
              syncSectionToConfig(data.client, String(data.section || ''), String(data.text || ''), data.config, sectionSources(data, options)),
            );
          }
          if (url.pathname === '/api/preview' || url.pathname === '/api/source') {
            return json(res, 200, await publications.preview(data, ip, url.pathname === '/api/source', req.headers['x-subgraft-browser']));
          }
          if (url.pathname === '/api/parse-nodes') {
            await publications.chargeApi(ip);
            if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
            if (typeof data.text !== 'string' || Buffer.byteLength(data.text) > options.maxConfigBytes) throw Error('节点正文超过大小限制');
            return json(res, 200, await parseUpstream(data.text, data.client, options.loadUtilities));
          }
          const management = req.headers['x-subgraft-management'];
          if (url.pathname === '/api/storage/test') {
            return json(res, 200, await publications.testStorage(data, ip, req.headers['x-subgraft-browser']));
          }
          if (url.pathname === '/api/publish') {
            const browser = req.headers['x-subgraft-browser'];
            const owner = createHash('sha256').update(validToken(browser) ? browser : ip).digest('hex');
            const result = await publications.publish(data, { management, owner, ip, browser });
            return json(res, result.readToken && !result.reused ? 201 : 200, {
              ...result, ...(result.readToken && { url: publicUrl + '/s/' + result.readToken }),
            });
          }
          if (['/api/publish/revoke', '/api/publish/rotate', '/api/publish/status', '/api/publish/draft', '/api/publish/rotate-management', '/api/publish/workspace'].includes(url.pathname)) {
            const action = url.pathname.split('/').at(-1);
            const result = await publications.manage(action, management, ip, data);
            return json(res, 200, { ...result, ...(result.readToken && { url: publicUrl + '/s/' + result.readToken }) });
          }
        }
        return json(res, 404, { error: '接口不存在' });
      }

      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: '不支持该请求' });
      if (options.serveStatic) return await options.serveStatic(req, res, url);
      return json(res, 404, { error: '文件不存在' });
    } catch (error) {
      const status = error.status || (error.code === 'ENOENT' ? 404 : error.code === 'ERR_INVALID_URL' ? 400 : error.code ? 503 : 400);
      if (status === 429 || status === 503) res.setHeader('Retry-After', '60');
      json(res, status, {
        ...(error.publicCode && { code: error.publicCode }),
        error: status === 404 && !error.status ? '文件不存在'
          : status >= 500 && !error.status ? '服务暂不可用'
          : error.code === 'ERR_INVALID_URL' ? '请求地址无效' : error.message,
      });
    }
  };
  return Object.assign(handler, { cleanup: publications.cleanup, close: publications.close });
}

