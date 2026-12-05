import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiHandler, createProtection } from './api-handler.mjs';
import { compressBuffer, createNodeHttpServer, startNodeServer } from './node-server.mjs';
import { publicationOptions } from './publications.mjs';

export function createApiServer(overrides = {}) {
  return createNodeHttpServer(createApiHandler({
    compress: compressBuffer,
    ...publicationOptions(process.env, { createProtection }),
    ...overrides,
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startNodeServer(createApiServer, { label: 'SubGraft API', serviceName: 'SubGraft 后端' });
}