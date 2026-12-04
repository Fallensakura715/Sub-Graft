import { createHash } from 'node:crypto';
import {
  compile,
  validate,
  sources,
  validateRuleSourceUrl,
} from '../shared/compiler.js';
import { listRepository } from './repositories.mjs';
import { CLIENTS, activeClientConfig, usesRemoteSubscriptions } from '../shared/model.js';
import { parseUpstream, parseUpstreamAll, userinfoHeader } from './subscriptions.mjs';
import { createPublications, secretsEqual, serviceError, validToken } from './publications.mjs';

const MAX = 12 * 1024 * 1024;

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

function subscriptionSources(data) {
  return Array.isArray(data.sources) ? data.sources : [];
}

async function compileRequest(data) {
  if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
  if (!data.config || typeof data.config !== 'object' || Array.isArray(data.config)) throw Error('缺少客户端配置');
  const active = activeClientConfig(data.config);
  for (const file of sources(active)) validateRuleSourceUrl(file.url);
  if (data.structuralOnly) {
    return validate(active, data.client, 'template');
  }
  const mode = data.mode === 'full' ? 'full' : 'template';
  const remoteSubscriptions = mode === 'full' && usesRemoteSubscriptions(data.client, data.config)
    ? subscriptionSources(data)
    : [];
  return compile(data.config, data.client, { mode, remoteSubscriptions });
}

export function createHandler(options) {
  const publications = createPublications(options, (data) => compileRequest(data));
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
          'Content-Security-Policy': "default-src 'none'; sandbox",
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
        const allowAnyOrigin = options.allowedOrigins.includes('*');
        const trustedOrigin = Boolean(origin && (allowAnyOrigin || options.allowedOrigins.includes(origin)));
        if (!trustedOrigin && ((origin && origin !== 'http://' + host && origin !== 'https://' + host && origin !== publicUrl) || req.headers['sec-fetch-site'] === 'cross-site')) {
          return json(res, 403, { error: '拒绝跨站请求' });
        }
        if (trustedOrigin) {
          res.setHeader('Access-Control-Allow-Origin', allowAnyOrigin ? '*' : origin);
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-SubGraft-Management, X-SubGraft-Browser');
          if (!allowAnyOrigin) res.setHeader('Vary', 'Origin');
          if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
        }
        if (req.method === 'GET' && url.pathname === '/api/health') {
          const userStorage = options.allowUserStorage
            ? ['s3', ...(options.allowPostgresStorage === false ? [] : ['postgres'])]
            : [];
          return json(res, 200, {
            ok: true, name: 'SubGraft', mode: options.serveStatic ? 'full' : 'backend', version: 2, publicUrl,
            database: options.driver, refreshSeconds: options.refreshMs / 1000,
            unusedDays: options.unusedMs / 86400000, neverPulledDays: options.unbuiltMs / 86400000,
            maxSources: options.maxSources, maxPublicationsPerBrowser: options.maxPerOwner,
            requestsPerLinkMinute: options.protection?.requestsPerLinkMinute ?? null,
            storage: ['default', ...userStorage],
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
        if (req.method === 'POST') {
          if (String(req.headers['content-type']).split(';')[0].trim().toLowerCase() !== 'application/json') throw Error('仅接受 JSON 请求');
          const data = await body(req);

          if (url.pathname === '/api/verify' && options.protection?.verifyChallenge) {
            return json(res, 200, await publications.verifyBrowser(data, ip, req.headers['x-subgraft-browser']));
          }
          if (url.pathname === '/api/source') {
            return json(res, 200, await publications.fetchSources(data, ip, req.headers['x-subgraft-browser']));
          }
          if (url.pathname === '/api/parse-nodes') {
            await publications.chargeApi(ip);
            if (!Object.hasOwn(CLIENTS, data.client)) throw Error('未知客户端');
            if (typeof data.text !== 'string' || Buffer.byteLength(data.text) > options.maxConfigBytes) throw Error('节点正文超过大小限制');
            const inputFormat = data.inputFormat === undefined ? 'auto' : String(data.inputFormat);
            const parsed = data.allClients === true
              ? await parseUpstreamAll(data.text, data.client, options.loadUtilities, { inputFormat })
              : await parseUpstream(data.text, data.client, options.loadUtilities);
            return json(res, 200, parsed);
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
      if (url.pathname === '/') {
        const payload = JSON.stringify({
          ok: true,
          name: 'SubGraft',
          mode: 'backend',
          version: 2,
          health: '/api/health',
        });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        return res.end(req.method === 'HEAD' ? undefined : payload);
      }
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
