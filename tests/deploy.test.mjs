import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { createApiServer } from '../src/server/api-server.mjs';
import { publicationOptions } from '../src/server/publications.mjs';
import { deriveStorageKey, openVault } from '../src/server/storage/objects.mjs';
import { handleWorkerApiRequest, handleWorkerScheduled } from '../src/server/worker-core.mjs';
import { createPreset } from '../src/server/presets.mjs';

const listen = (server) => new Promise((resolve) =>
  server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port)));
const close = async (...servers) => {
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};

function createFakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  function makeStatement(sql, params = []) {
    return {
      sql,
      params,
      bind(...nextParams) {
        return makeStatement(sql, nextParams);
      },
      async all() {
        const stmt = db.prepare(sql);
        const results = /^\s*SELECT\b/i.test(sql) ? stmt.all(...params) : (stmt.run(...params), []);
        return { results };
      },
      async first(column) {
        const row = db.prepare(sql).get(...params);
        if (!row) return null;
        return column ? row[column] : row;
      },
      async run() {
        db.prepare(sql).run(...params);
        return { success: true };
      },
    };
  }
  return {
    prepare(sql) {
      return makeStatement(sql);
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const outputs = [];
        for (const item of statements) {
          const stmt = db.prepare(item.sql);
          if (/^\s*SELECT\b/i.test(item.sql)) {
            outputs.push({ results: stmt.all(...item.params) });
          } else {
            stmt.run(...item.params);
            outputs.push({ results: [] });
          }
        }
        db.exec('COMMIT');
        return outputs;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}

test('storage key parser supports 32-byte base64, 64-char hex, and >=32-char HKDF passphrases while rejecting weak keys', async () => {
  const rawBytes = Buffer.alloc(32, 7);
  const b64 = rawBytes.toString('base64');
  assert.deepEqual(deriveStorageKey(b64), rawBytes);

  const hex = rawBytes.toString('hex');
  assert.deepEqual(deriveStorageKey(hex), rawBytes);

  const phrase = 'subgraft-super-secret-deployment-passphrase-2026';
  const derivedA = deriveStorageKey(phrase);
  const derivedB = deriveStorageKey(phrase);
  assert.equal(derivedA.length, 32);
  assert.deepEqual(derivedA, derivedB);

  const vault = await openVault({ key: phrase, driver: 'postgres', publicMode: true });
  const sealed = vault.seal({ ok: true }, 'ctx');
  assert.deepEqual(vault.read(sealed, 'ctx'), { ok: true });

  assert.equal(deriveStorageKey('too-short'), null);
  await assert.rejects(
    () => openVault({ key: 'too-short', driver: 'sqlite', sqlitePath: ':memory:', publicMode: false }),
    /SUBGRAFT_STORAGE_KEY/,
  );
});

test('publicationOptions auto-detects Vercel and Railway platform env vars, unlocks self-hosted mode, and normalizes CORS origins', () => {
  const key = Buffer.alloc(32, 9).toString('base64');

  const vercelAuto = publicationOptions({
    VERCEL: '1',
    POSTGRES_URL: 'postgresql://user:pw@ep-demo.neon.tech/neondb?sslmode=require',
    VERCEL_PROJECT_PRODUCTION_URL: 'subgraft-api.vercel.app',
    SUBGRAFT_STORAGE_KEY: key,
    SUBGRAFT_PUBLIC: '0',
    SUBGRAFT_ALLOWED_ORIGINS: 'https://web.example.com/, https://web.example.com, *',
  });
  assert.equal(vercelAuto.driver, 'postgres');
  assert.equal(vercelAuto.databaseUrl, 'postgresql://user:pw@ep-demo.neon.tech/neondb?sslmode=require');
  assert.equal(vercelAuto.publicUrl, 'https://subgraft-api.vercel.app');
  assert.equal(vercelAuto.publicMode, false);
  assert.equal(vercelAuto.policy.publicMode, true);
  assert.equal(vercelAuto.refreshMs, 0);
  assert.deepEqual(vercelAuto.allowedOrigins, ['https://web.example.com', '*']);

  const railwayAuto = publicationOptions({
    RAILWAY_PUBLIC_DOMAIN: 'subgraft-prod.up.railway.app',
    DATABASE_URL: 'postgresql://postgres:pw@db.railway.internal:5432/railway',
    SUBGRAFT_STORAGE_KEY: key,
  });
  assert.equal(railwayAuto.driver, 'postgres');
  assert.equal(railwayAuto.publicUrl, 'https://subgraft-prod.up.railway.app');

  const workerAuto = publicationOptions(
    { SUBGRAFT_STORAGE_KEY: key, SUBGRAFT_PUBLIC: '0' },
    { openDatabase: () => ({}), allowPostgresStorage: false },
  );
  assert.equal(workerAuto.driver, 'd1');
  assert.equal(workerAuto.publicUrl, '');
  assert.equal(workerAuto.publicMode, false);
  assert.equal(workerAuto.policy.publicMode, true);
  assert.equal(workerAuto.allowPostgresStorage, false);

  assert.throws(
    () => publicationOptions({ SUBGRAFT_ALLOWED_ORIGINS: 'not-a-valid-origin' }),
    /SUBGRAFT_ALLOWED_ORIGINS/,
  );
});

test('pure backend api-server serves JSON status on /, exposes backend mode, and supports wildcard and normalized CORS', async () => {
  const app = createApiServer({
    sqlitePath: ':memory:',
    allowedOrigins: ['*'],
    allowPostgresStorage: false,
  });
  const url = await listen(app);
  try {
    const rootRes = await fetch(url + '/');
    assert.equal(rootRes.status, 200);
    assert.match(rootRes.headers.get('content-type'), /application\/json/);
    const rootJson = await rootRes.json();
    assert.equal(rootJson.ok, true);
    assert.equal(rootJson.mode, 'backend');

    const preflight = await fetch(url + '/api/publish', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://frontend.pages.dev',
        'Sec-Fetch-Site': 'cross-site',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
    assert.equal(preflight.headers.get('access-control-allow-credentials'), null);

    const healthRes = await fetch(url + '/api/health', {
      headers: {
        Origin: 'https://frontend.pages.dev',
        'Sec-Fetch-Site': 'cross-site',
      },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
    const health = await healthRes.json();
    assert.equal(health.mode, 'backend');
    assert.deepEqual(health.storage, ['default', 's3']);

    // Cross-site request without Origin header remains blocked
    const noOriginCrossSite = await fetch(url + '/api/health', {
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    });
    assert.equal(noOriginCrossSite.status, 403);
  } finally {
    await close(app);
  }
});

test('Workers backend auto-initializes an empty D1 database, derives publicUrl from request origin, and excludes postgres storage', async () => {
  const { D1_SCHEMA_STATEMENTS } = await import('../.runtime/worker/d1-schema.mjs');
  const d1 = createFakeD1();
  const runtime = {
    initializeUtilities: () => ({ parse: () => [], produce: () => '' }),
    schemaStatements: D1_SCHEMA_STATEMENTS,
    allowPostgresStorage: false,
  };
  const env = {
    DB: d1,
    SUBGRAFT_PUBLIC: '0',
    SUBGRAFT_ALLOWED_ORIGINS: '*',
    SUBGRAFT_STORAGE_KEY: 'worker-auto-init-random-secret-key-at-least-32-chars',
  };
  try {
    // Missing D1 binding / key report clear Chinese 503 messages
    const noDb = await handleWorkerApiRequest(new Request('https://api.workers.dev/api/health'), {}, runtime);
    assert.equal(noDb.status, 503);
    assert.match((await noDb.json()).error, /D1/);

    const noKey = await handleWorkerApiRequest(new Request('https://api.workers.dev/api/health'), { DB: d1 }, runtime);
    assert.equal(noKey.status, 503);
    assert.match((await noKey.json()).error, /SUBGRAFT_STORAGE_KEY/);

    // Root JSON status works on empty D1
    const rootRes = await handleWorkerApiRequest(new Request('https://api.workers.dev/'), env, runtime);
    assert.equal(rootRes.status, 200);
    assert.equal((await rootRes.json()).mode, 'backend');

    // Health reports backend mode, d1 database, and no postgres storage
    const healthRes = await handleWorkerApiRequest(
      new Request('https://api.workers.dev/api/health', { headers: { Origin: 'https://web.pages.dev' } }),
      env,
      runtime,
    );
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
    const health = await healthRes.json();
    assert.equal(health.mode, 'backend');
    assert.equal(health.database, 'd1');
    assert.equal(health.publicUrl, 'https://api.workers.dev');
    assert.deepEqual(health.storage, ['default', 's3']);

    // Publishing directly to an uninitialized empty D1 auto-creates tables and returns a live pull URL
    const config = createPreset('clash', 'simple');
    const pubRes = await handleWorkerApiRequest(
      new Request('https://api.workers.dev/api/publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://web.pages.dev',
        },
        body: JSON.stringify({
          client: 'clash',
          config,
          sources: [{ id: 's1', name: 'Demo', url: 'https://sub.example.com/feed' }],
        }),
      }),
      env,
      runtime,
    );
    assert.equal(pubRes.status, 201);
    const pub = await pubRes.json();
    assert.ok(pub.url.startsWith('https://api.workers.dev/s/'));

    const pullRes = await handleWorkerApiRequest(new Request(pub.url), env, runtime);
    assert.equal(pullRes.status, 200);
    const yamlText = await pullRes.text();
    assert.match(yamlText, /proxy-providers:/);

    // Rejects user postgres storage on slim Workers backend
    const pgTestRes = await handleWorkerApiRequest(
      new Request('https://api.workers.dev/api/storage/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storage: { mode: 'postgres', databaseUrl: 'postgresql://u:p@db.demo.supabase.co/postgres' },
        }),
      }),
      env,
      runtime,
    );
    assert.equal(pgTestRes.status, 400);
    assert.match((await pgTestRes.json()).error, /PostgreSQL/);

    // Scheduled cleanup also succeeds
    await handleWorkerScheduled(env, runtime);

    // Verify workers.backend.js never references postgres or ASSETS
    const workerBackendSource = await readFile(new URL('../workers.backend.js', import.meta.url), 'utf8');
    assert.doesNotMatch(workerBackendSource, /postgres|ASSETS|workerCsp/);
  } finally {
    d1.close();
  }
});

test('stageDeployTargets builds slim, isolated, self-contained trees for all 5 deploy branches without private-protection', async () => {
  const { mkdtemp, rm, access, readdir } = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const { DEPLOY_TARGETS, stageDeployTargets } = await import('../src/scripts/stage-deploy-targets.mjs');

  const tmp = await mkdtemp(path.join(os.tmpdir(), 'subgraft-stage-'));
  const exists = (p) => access(p).then(() => true, () => false);
  async function walk(dir, base = dir) {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(base, full).replace(/\\/g, '/');
      out.push(rel);
      if (entry.isDirectory()) out.push(...await walk(full, base));
    }
    return out;
  }

  try {
    const staged = await stageDeployTargets({ outDir: tmp });
    assert.deepEqual(staged.targets.map((t) => t.name), [...DEPLOY_TARGETS]);

    // Every staged target must exclude private-protection, .env, and tests
    for (const { name, dir } of staged.targets) {
      const files = await walk(dir);
      assert.ok(!files.some((f) => f.includes('private-protection')), name + ' leaked private-protection');
      assert.ok(!files.some((f) => /(^|\/)\.env(\.|$)/.test(f)), name + ' leaked .env');
      assert.ok(!files.some((f) => f === 'tests' || f.startsWith('tests/')), name + ' leaked tests/');
      assert.ok(files.includes('LICENSE'), name + ' missing LICENSE');
    }

    // 1. deploy-workers-backend: zero frontend, zero postgres, zero schemas/section-sync, D1 auto-provision
    const wb = path.join(tmp, 'deploy-workers-backend');
    const wbPkg = JSON.parse(await readFile(path.join(wb, 'package.json'), 'utf8'));
    assert.deepEqual(Object.keys(wbPkg.dependencies).sort(), ['aws4', 'ipaddr.js', 'yaml']);
    assert.equal(wbPkg.devDependencies, undefined);
    const wbWrangler = await readFile(path.join(wb, 'wrangler.toml'), 'utf8');
    assert.doesNotMatch(wbWrangler, /\[assets\]|00000000-0000-0000-0000-000000000000/);
    assert.match(wbWrangler, /SUBGRAFT_ALLOWED_ORIGINS = "\*"/);
    assert.equal(await exists(path.join(wb, 'src/shared/schemas')), false);
    assert.equal(await exists(path.join(wb, 'src/shared/section-sync')), false);
    assert.equal(await exists(path.join(wb, 'src/server/storage/postgres-objects.mjs')), false);
    assert.equal(await exists(path.join(wb, 'src/server/storage/database.mjs')), false);
    assert.equal(await exists(path.join(wb, 'public')), false);
    await execFileAsync(process.execPath, [path.join(wb, 'src/scripts/prepare-worker.mjs')], { cwd: wb });
    const wbProtection = await readFile(path.join(wb, '.runtime/worker/protection.mjs'), 'utf8');
    assert.match(wbProtection, /createProtection = undefined/);
    assert.equal(await exists(path.join(wb, '.runtime/worker/d1-schema.mjs')), true);

    // 2. deploy-workers-full: builds frontend + worker, auto-provisioned D1
    const wf = path.join(tmp, 'deploy-workers-full');
    const wfWrangler = await readFile(path.join(wf, 'wrangler.toml'), 'utf8');
    assert.match(wfWrangler, /pnpm build && node src\/scripts\/prepare-worker\.mjs/);
    assert.match(wfWrangler, /\[assets\]/);
    assert.doesNotMatch(wfWrangler, /00000000-0000-0000-0000-000000000000/);

    // 3. deploy-vercel-backend: pure API Function, zero Vite/dist/frontend/schemas
    const vb = path.join(tmp, 'deploy-vercel-backend');
    const vbPkg = JSON.parse(await readFile(path.join(vb, 'package.json'), 'utf8'));
    assert.deepEqual(Object.keys(vbPkg.dependencies).sort(), ['aws4', 'ipaddr.js', 'postgres', 'yaml']);
    assert.equal(vbPkg.devDependencies, undefined);
    const vbVercel = JSON.parse(await readFile(path.join(vb, 'vercel.json'), 'utf8'));
    assert.equal(vbVercel.framework, undefined);
    assert.equal(vbVercel.outputDirectory, undefined);
    assert.ok(vbVercel.rewrites.some((r) => r.source === '/' && r.destination.includes('__subgraft_root=1')));
    assert.equal(await exists(path.join(vb, 'src/shared/schemas')), false);
    assert.equal(await exists(path.join(vb, 'src/server/server.mjs')), false);
    assert.equal(await exists(path.join(vb, 'api/subgraft.mjs')), true);

    // 4. deploy-frontend: pure static frontend, zero src/server and zero api/
    const fe = path.join(tmp, 'deploy-frontend');
    assert.equal(await exists(path.join(fe, 'src/server')), false);
    assert.equal(await exists(path.join(fe, 'api')), false);
    assert.equal(await exists(path.join(fe, 'public/_headers')), true);
    const feVite = await readFile(path.join(fe, 'vite.config.js'), 'utf8');
    assert.doesNotMatch(feVite, /src\/server/);
    assert.match(feVite, /__SUBGRAFT_VERSION__/);
    const feWrangler = await readFile(path.join(fe, 'wrangler.toml'), 'utf8');
    assert.match(feWrangler, /\[assets\]/);
    assert.doesNotMatch(feWrangler, /^main\s*=/m);
    const feVercel = JSON.parse(await readFile(path.join(fe, 'vercel.json'), 'utf8'));
    assert.equal(feVercel.framework, 'vite');
    assert.equal(feVercel.functions, undefined);

    // 5. deploy-docker-backend: slim Dockerfile + railway.json + backend only
    const db = path.join(tmp, 'deploy-docker-backend');
    const dbPkg = JSON.parse(await readFile(path.join(db, 'package.json'), 'utf8'));
    assert.deepEqual(Object.keys(dbPkg.dependencies).sort(), ['aws4', 'ipaddr.js', 'postgres', 'yaml']);
    const dbRailway = JSON.parse(await readFile(path.join(db, 'railway.json'), 'utf8'));
    assert.equal(dbRailway.deploy.healthcheckPath, '/api/health');
    assert.equal(await exists(path.join(db, 'src/shared/schemas')), false);
    assert.equal(await exists(path.join(db, 'public')), false);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('Dockerfile, package.json, railway.json, compose files, workflows, and frontend URL helpers remain consistent', async () => {
  const { parse: parseYaml } = await import('yaml');
  const { parseBackendQueryParam } = await import('../src/utils/api.js');
  const { presetUrl } = await import('../src/utils/presets.js');

  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.license, 'AGPL-3.0-or-later');
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['aws4', 'ipaddr.js', 'postgres', 'yaml']);
  assert.ok(pkg.devDependencies.vue && pkg.devDependencies['qrcode-generator']);

  const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
  assert.match(dockerfile, /AS backend/);
  assert.match(dockerfile, /SUBGRAFT_ALLOWED_ORIGINS=\*/);
  assert.match(dockerfile, /CMD \["node", "src\/server\/api-server\.mjs"\]/);
  assert.match(dockerfile, /FROM backend AS full/);
  assert.match(dockerfile, /ENV SUBGRAFT_ALLOWED_ORIGINS=\r?\nCMD \["node", "src\/server\/server\.mjs"\]/);

  const railway = JSON.parse(await readFile(new URL('../railway.json', import.meta.url), 'utf8'));
  assert.equal(railway.build.builder, 'DOCKERFILE');
  assert.equal(railway.deploy.healthcheckPath, '/api/health');

  for (const yamlPath of [
    '../docker-compose.yml',
    '../docker-compose.backend.yml',
    '../.github/workflows/docker.yml',
    '../.github/workflows/deploy-branches.yml',
    '../.github/workflows/pages.yml',
  ]) {
    const parsed = parseYaml(await readFile(new URL(yamlPath, import.meta.url), 'utf8'));
    assert.ok(parsed && typeof parsed === 'object', yamlPath);
  }

  assert.equal(parseBackendQueryParam('?backend=https://api.example.com/'), 'https://api.example.com');
  assert.equal(parseBackendQueryParam('?backend=https://api.example.com/extra/path'), '');
  assert.equal(parseBackendQueryParam('?backend=javascript:alert(1)'), '');
  assert.equal(presetUrl('clash', 'simple'), '/presets/clash-simple.json');
});
