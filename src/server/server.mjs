import { createHash } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createApiHandler, createProtection, challengeOrigin } from './api-handler.mjs';
import { compressBuffer, selectEncoding } from './handler.mjs';
import { publicationOptions, serviceError } from './publications.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const staticTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const compressibleStaticExts = new Set(['.js', '.css', '.html', '.json', '.svg']);

function etagMatches(header, etag) {
  if (typeof header !== 'string' || !header.trim()) return false;
  const normalize = (tag) => tag.trim().replace(/^W\//i, '');
  const target = normalize(etag);
  return header.split(',').some((part) => {
    const trimmed = part.trim();
    return trimmed === '*' || normalize(trimmed) === target;
  });
}

async function serveStatic(req, res, url, staticRoot = path.join(root, 'dist')) {
  let decoded;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    throw serviceError(400, '无效路径');
  }
  const rel = url.pathname === '/' ? 'index.html' : decoded.replace(/^\//, '');
  const resolvedRoot = path.resolve(staticRoot);
  const file = path.resolve(resolvedRoot, rel);
  if (!file.startsWith(resolvedRoot + path.sep)) throw serviceError(403, '无效路径');
  let content;
  try {
    content = await readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') throw serviceError(404, '文件不存在');
    throw error;
  }
  const ext = path.extname(file).toLowerCase();
  const isHashedAsset = url.pathname.startsWith('/assets/');
  const isSemiStatic = url.pathname.startsWith('/presets/') || url.pathname.startsWith('/client-icons/');
  const isIndex = url.pathname === '/' || url.pathname === '/index.html';
  const compressible = compressibleStaticExts.has(ext);
  const etag = isSemiStatic || isIndex
    ? 'W/"' + createHash('sha256').update(content).digest('base64url').slice(0, 24) + '"'
    : '';
  const cacheControl = isHashedAsset
    ? 'public, max-age=31536000, immutable'
    : isSemiStatic
      ? 'public, max-age=86400'
      : isIndex
        ? 'no-cache'
        : '';
  const challengeSources = challengeOrigin ? ' ' + challengeOrigin : '';
  const frameSources = challengeOrigin || "'none'";
  const baseHeaders = {
    'Content-Type': Object.hasOwn(staticTypes, ext) ? staticTypes[ext] : 'application/octet-stream',
    ...(cacheControl && { 'Cache-Control': cacheControl }),
    ...(etag && { ETag: etag }),
    ...(compressible && { Vary: 'Accept-Encoding' }),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      `default-src 'self'; script-src 'self'${challengeSources}; frame-src ${frameSources}; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
  };
  if (etag && etagMatches(req.headers['if-none-match'], etag)) {
    res.writeHead(304, baseHeaders);
    return res.end();
  }
  const encoding = compressible ? selectEncoding(req.headers['accept-encoding']) : '';
  const payload = encoding && req.method !== 'HEAD' ? await compressBuffer(content, encoding) : content;
  res.writeHead(200, {
    ...baseHeaders,
    ...(encoding && { 'Content-Encoding': encoding }),
  });
  res.end(req.method === 'HEAD' ? undefined : payload);
}

export function createHandler(options = publicationOptions(process.env, { createProtection })) {
  const staticDir = options.staticDir;
  return createApiHandler({
    serveStatic: (req, res, url) => serveStatic(req, res, url, staticDir),
    ...options,
  });
}

export function createServer(overrides = {}) {
  const handler = createHandler({ ...publicationOptions(process.env, { createProtection }), ...overrides });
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
      ? '端口 ' + port + ' 已被占用，请先停止占用该端口的服务再启动 SubGraft。'
      : 'SubGraft 服务启动失败' + (error.code ? '（' + error.code + '）' : '。'));
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log('SubGraft: http://' + host + ':' + port);
    void server.cleanup().catch(() => console.error('发布存储初始化或清理失败'));
    const cleanup = setInterval(() => { void server.cleanup().catch(() => {}); }, 3600000);
    cleanup.unref();
    server.on('close', () => clearInterval(cleanup));
  });
}
