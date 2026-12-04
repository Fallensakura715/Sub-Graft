import { handleWorkerApiRequest, handleWorkerScheduled } from './src/server/worker-core.mjs';
import { openPostgresDatabase } from './src/server/storage/postgres-db.mjs';
import { createPostgresObjectRequest } from './src/server/storage/postgres-objects.mjs';
import { initializeUtilities } from './.runtime/worker/proxy-utils.mjs';
import { createProtection, challengeOrigin } from './.runtime/worker/protection.mjs';
import { D1_SCHEMA_STATEMENTS, MAIN_SCHEMA_STATEMENTS } from './.runtime/worker/d1-schema.mjs';

const challengeSources = challengeOrigin ? ' ' + challengeOrigin : '';
const frameSources = challengeOrigin || "'none'";
const workerCsp = `default-src 'self'; script-src 'self'${challengeSources}; frame-src ${frameSources}; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`;

const runtime = {
  initializeUtilities,
  createProtection,
  schemaStatements: D1_SCHEMA_STATEMENTS,
  mainSchemaStatements: MAIN_SCHEMA_STATEMENTS,
  allowPostgresStorage: true,
  createPostgresObjectRequest,
  openPostgresDatabase,
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/s/') && env.ASSETS) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.headers.get('content-type')?.startsWith('text/html')) {
        const headers = new Headers(asset.headers);
        headers.set('Referrer-Policy', 'no-referrer');
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Content-Security-Policy', workerCsp);
        return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
      }
      return asset;
    }
    return handleWorkerApiRequest(request, env, runtime);
  },
  scheduled(_event, env) {
    return handleWorkerScheduled(env, runtime);
  },
};
