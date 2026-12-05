import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib';
import { createApiHandler, createProtection, challengeOrigin } from './api-handler.mjs';
import { buildCsp } from './csp.mjs';
import { createNodeHttpServer, startNodeServer } from './node-server.mjs';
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
const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

function selectEncoding(acceptEncoding) {
  if (typeof acceptEncoding !== 'string') return '';
  let brQ = 0;
  let gzipQ = 0;
  for (const raw of acceptEncoding.split(',')) {
    const [namePart, ...params] = raw.trim().toLowerCase().split(';');
    const name = namePart.trim();
    if (name !== 'br' && name !== 'gzip') continue;
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const q = qParam ? Number(qParam.slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) continue;
    const clamped = Math.min(1, q);
    if (name === 'br' && clamped > brQ) brQ = clamped;
    if (name === 'gzip' && clamped > gzipQ) gzipQ = clamped;
  }
  if (brQ === 0 && gzipQ === 0) return '';
  return brQ >= gzipQ ? 'br' : 'gzip';
}

function compressBuffer(buffer, encoding) {
  if (encoding === 'br') {
    return brotliAsync(buffer, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } });
  }
  if (encoding === 'gzip') {
    return gzipAsync(buffer);
  }
  return buffer;
}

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