import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createApiHandler, createProtection, challengeOrigin } from './api-handler.mjs';
import { buildCsp } from './csp.mjs';
import { selectEncoding } from './handler.mjs';
import { compressBuffer, createNodeHttpServer, startNodeServer } from './node-server.mjs';
import { publicationOptions, serviceError } from './publications.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const staticCsp = buildCsp(challengeOrigin);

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
  const baseHeaders = {
    'Content-Type': Object.hasOwn(staticTypes, ext) ? staticTypes[ext] : 'application/octet-stream',
    ...(cacheControl && { 'Cache-Control': cacheControl }),
    ...(etag && { ETag: etag }),
    ...(compressible && { Vary: 'Accept-Encoding' }),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': staticCsp,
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
    compress: compressBuffer,
    serveStatic: (req, res, url) => serveStatic(req, res, url, staticDir),
    ...options,
  });
}

export function createServer(overrides = {}) {
  return createNodeHttpServer(createHandler({ ...publicationOptions(process.env, { createProtection }), ...overrides }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startNodeServer(createServer, { label: 'SubGraft', serviceName: 'SubGraft' });
}