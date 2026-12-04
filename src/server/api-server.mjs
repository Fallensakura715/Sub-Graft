import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiHandler, createProtection } from './api-handler.mjs';
import { publicationOptions } from './publications.mjs';

export function createApiServer(overrides = {}) {
  const handler = createApiHandler({ ...publicationOptions(process.env, { createProtection }), ...overrides });
  const server = http.createServer(handler);
  server.on('close', () => { void handler.close(); });
  return Object.assign(server, { cleanup: handler.cleanup });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3210);
  const host = process.env.HOST || '127.0.0.1';
  const server = createApiServer();
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE'
      ? '端口 ' + port + ' 已被占用，请先停止占用该端口的服务再启动 SubGraft 后端。'
      : 'SubGraft 后端服务启动失败' + (error.code ? '（' + error.code + '）' : '。'));
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log('SubGraft API: http://' + host + ':' + port);
    void server.cleanup().catch(() => console.error('发布存储初始化或清理失败'));
    const cleanup = setInterval(() => { void server.cleanup().catch(() => {}); }, 3600000);
    cleanup.unref();
    server.on('close', () => clearInterval(cleanup));
  });
}
