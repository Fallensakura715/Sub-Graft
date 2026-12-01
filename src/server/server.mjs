import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { access, readFile } from 'node:fs/promises';
import { createHandler as createRequestHandler } from './handler.mjs';
import { publicationOptions, serviceError } from './publications.mjs';
import { openDatabase } from './storage/database.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const protectionUrl = new URL('../../deploy/private-protection/index.mjs', import.meta.url);
const hasProtection = await access(protectionUrl).then(() => true, (error) => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
const { createProtection, challengeOrigin } = hasProtection ? await import(protectionUrl.href) : {};

async function serveStatic(req, res, url) {
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\//, '');
  const staticRoot = path.join(root, 'dist');
  const file = path.resolve(staticRoot, rel);
  if (!file.startsWith(staticRoot + path.sep)) throw serviceError(403, '无效路径');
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
  const challengeSources = challengeOrigin ? ' ' + challengeOrigin : '';
  const frameSources = challengeOrigin || "'none'";
  res.writeHead(200, {
    'Content-Type': types[path.extname(file)] || 'application/octet-stream',
    ...(isHashedAsset ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {}),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      `default-src 'self'; script-src 'self'${challengeSources}; frame-src ${frameSources}; style-src 'self'; img-src 'self' data:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
  });
  res.end(req.method === 'HEAD' ? undefined : content);
}

export function createHandler(options = publicationOptions(process.env, { createProtection })) {
  return createRequestHandler({
    serveStatic,
    clientIp: process.env.VERCEL === '1'
      ? (req) => String(req.headers['x-vercel-forwarded-for'] || '').split(',')[0].trim()
      : undefined,
    ...options,
    openDatabase: options.openDatabase || openDatabase,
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
