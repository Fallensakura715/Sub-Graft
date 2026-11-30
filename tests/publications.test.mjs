import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server/server.mjs';
import { publicationOptions } from '../src/server/publications.mjs';
import { createPreset } from '../src/server/presets.mjs';
import { CLIENTS, newRule } from '../src/shared/model.js';
import { parseUpstream } from '../src/server/subscriptions.mjs';
import { openDatabase } from '../src/server/storage/database.mjs';

const addr = 'https://nodes.example/first';
const sample = (name, host = 'proxy.example') => 'ss://YWVzLTEyOC1nY206cGFzcw@' + host + ':443#' + name;
const source = (id, name, url = addr) => ({ id, name, url });
const listen = (app) => new Promise((resolve) => app.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + app.address().port)));
const close = (app) => new Promise((resolve) => { app.closeAllConnections(); app.close(resolve); });
const post = (url, data, managementToken) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(managementToken && { 'X-Studio-Management': managementToken }) },
  body: JSON.stringify(data),
});
const good = (text = sample('One'), info = 'upload=4; download=5; total=100; expire=1700000000') => ({
  status: 200, text, headers: { 'subscription-userinfo': info },
});

test('Sub-Store emits native nodes for all six targets', async () => {
  for (const client of Object.keys(CLIENTS)) {
    const [node] = await parseUpstream(sample('One'), client);
    assert.equal(node.tag || node.name, 'One', client);
  }
});

test('fixed links update, preserve source stats on failure, rotate and revoke with a separate token', async () => {
  let broken = false;
  const app = createServer({ sqlitePath: ':memory:', request: async () => broken ? { status: 500 } : good() });
  const url = await listen(app);
  try {
    const body = { client: 'mihomo', config: createPreset('mihomo', 'simple'), sources: [source('one', 'First')] };
    const created = await post(url + '/api/publish', body);
    assert.equal(created.status, 201);
    const pub = await created.json();
    assert.notEqual(pub.readToken, pub.managementToken);
    assert.equal(new URL(pub.url).pathname, '/s/' + pub.readToken);
    const first = await fetch(pub.url);
    assert.match(first.headers.get('content-type'), /yaml/);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal(first.headers.get('subscription-userinfo'), 'upload=4; download=5; total=100; expire=1700000000');
    const previous = await first.text();
    assert.match(previous, /One/);
    assert.equal((await post(url + '/api/publish/revoke', {}, pub.readToken)).status, 404);
    body.config.rules.push({ ...newRule(), type: 'domain', values: 'updated.example', policy: 'DIRECT' });
    const updated = await post(url + '/api/publish', body, pub.managementToken);
    assert.equal(updated.status, 200);
    const update = await updated.json();
    assert.equal(update.version, 2);
    assert.equal(update.readToken, undefined);
    broken = true;
    const stale = await fetch(pub.url);
    assert.equal(await stale.text(), previous);
    assert.equal(stale.headers.get('subscription-userinfo'), first.headers.get('subscription-userinfo'));
    const fresh = await (await post(url + '/api/publish', body)).json();
    assert.equal((await fetch(fresh.url)).status, 503);
    broken = false;
    assert.match(await (await fetch(pub.url)).text(), /updated\.example/);
    const rotated = await (await post(url + '/api/publish/rotate', {}, pub.managementToken)).json();
    assert.equal((await fetch(pub.url)).status, 404);
    assert.equal((await fetch(rotated.url)).status, 200);
    assert.equal((await post(url + '/api/publish/revoke', {}, pub.managementToken)).status, 200);
    assert.equal((await fetch(rotated.url)).status, 404);
  } finally { await close(app); }
});

test('two server instances share a refresh lease and preserve multi-source memberships', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-lease-'));
  const sqlitePath = path.join(dir, 'sqlite.db');
  const hits = [];
  const request = async (url) => {
    hits.push(url);
    await new Promise((resolve) => setTimeout(resolve, 80));
    return good(sample('Shared', url.includes('second') ? 'other.example' : 'proxy.example'));
  };
  const a = createServer({ sqlitePath, request });
  const b = createServer({ sqlitePath, request });
  const [urlA, urlB] = await Promise.all([listen(a), listen(b)]);
  try {
    const config = createPreset('singbox', 'simple');
    config.groups[0].includeSubscriptions = ['first'];
    const response = await post(urlA + '/api/publish', {
      client: 'singbox', config, sources: [source('first', 'Alpha'), source('second', 'Beta', 'https://nodes.example/second')],
    });
    assert.equal(response.status, 201);
    const { readToken } = await response.json();
    const [first, second] = await Promise.all([fetch(urlA + '/s/' + readToken), fetch(urlB + '/s/' + readToken)]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.headers.get('subscription-userinfo'), null);
    const output = await first.json();
    assert.deepEqual(output, await second.json());
    assert.equal(hits.length, 2);
    assert.ok(output.outbounds.some((node) => node.tag === 'Shared Beta'));
    const group = output.outbounds.find((node) => node.tag === 'PROXY');
    assert.ok(group.outbounds.includes('Shared Alpha'));
    assert.ok(!group.outbounds.includes('Shared Beta'));
  } finally {
    await Promise.all([close(a), close(b)]);
    await new Promise((resolve) => setTimeout(resolve, 25));
    await rm(dir, { recursive: true, force: true });
  }
});

test('native remote subscriptions fetch only HEAD and omit unavailable usage', async () => {
  const methods = [];
  const app = createServer({ sqlitePath: ':memory:', request: async (_url, { method }) => {
    methods.push(method);
    return { status: 405, headers: {} };
  } });
  const url = await listen(app);
  try {
    for (const client of ['loon', 'quantumultx', 'shadowrocket']) {
      const body = { client, config: createPreset(client, 'simple'), sources: [{ ...source('one', 'First'), remote: true }] };
      const response = await post(url + '/api/publish', body);
      assert.equal(response.status, 201);
      const pull = await fetch((await response.json()).url);
      assert.equal(pull.status, 200, client);
      assert.equal(pull.headers.get('subscription-userinfo'), null);
      assert.ok((await pull.text()).includes(addr), client);
    }
    assert.deepEqual(methods, ['HEAD', 'HEAD', 'HEAD']);
  } finally { await close(app); }
});

test('public quotas reject new spam and cleanup releases idle publication slots', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'studio-quota-'));
  const sqlitePath = path.join(dir, 'sqlite.db');
  const app = createServer({
    sqlitePath, publicMode: true, maxPublications: 1, maxPerOwner: 1, unbuiltMs: 10000,
    key: Buffer.alloc(32, 7).toString('base64'), verifyChallenge: async (proof) => proof === 'fixture',
    request: async () => good(),
  });
  const url = await listen(app);
  let db;
  try {
    const input = { client: 'mihomo', config: createPreset('mihomo', 'simple'), sources: [source('one', 'First')] };
    assert.equal((await post(url + '/api/publish', input)).status, 403);
    input.challenge = 'fixture';
    const response = await post(url + '/api/publish', input);
    assert.equal(response.status, 201);
    const { url: pullUrl } = await response.json();
    assert.equal((await post(url + '/api/publish', input)).status, 503);
    db = await openDatabase({ driver: 'sqlite', sqlitePath });
    const [row] = await db.all('SELECT * FROM studio_publication');
    assert.equal(row.config.includes(addr), false);
    assert.equal(pullUrl.includes(row.read_digest), false);
    await db.all('UPDATE studio_publication SET created = ?', Date.now() - 20000);
    assert.equal((await fetch(pullUrl)).status, 404);
    await app.cleanup();
    assert.deepEqual(await db.all('SELECT id FROM studio_publication'), []);
    assert.equal((await post(url + '/api/publish', input)).status, 201);
  } finally {
    if (db) await db.close();
    await close(app);
    await new Promise((resolve) => setTimeout(resolve, 25));
    await rm(dir, { recursive: true, force: true });
  }
});

test('moving a publication to user storage preserves its link and removes obsolete objects', async () => {
  const stored = new Map();
  const objects = {
    async put(_binding, key, value) { stored.set(key, value); },
    async get(_binding, key) { assert.ok(stored.has(key)); return stored.get(key); },
    async remove(_binding, key) { stored.delete(key); },
  };
  let offline = false;
  const app = createServer({ sqlitePath: ':memory:', allowUserStorage: true, objects,
    request: async () => offline ? { status: 500 } : good(),
  });
  const url = await listen(app);
  try {
    const data = { client: 'mihomo', config: createPreset('mihomo', 'simple'), sources: [source('one', 'First')] };
    const initial = await (await post(url + '/api/publish', data)).json();
    const first = await (await fetch(initial.url)).text();
    offline = true;
    const moved = await post(url + '/api/publish', {
      ...data, storage: { mode: 'user', type: 's3', endpoint: 'https://storage.example', bucket: 'private-bucket',
        accessKeyId: 'test-id', secretAccessKey: 'test-secret' },
    }, initial.managementToken);
    assert.equal(moved.status, 200);
    assert.equal(await (await fetch(initial.url)).text(), first);
    assert.equal(stored.size, 2);
    assert.ok([...stored.values()].every((value) => !value.includes(addr) && !value.includes('test-secret')));
    assert.equal((await post(url + '/api/publish/revoke', {}, initial.managementToken)).status, 200);
    assert.equal((await fetch(initial.url)).status, 404);
    assert.equal((await app.cleanup()).failed, 0);
    assert.equal(stored.size, 0);
  } finally { await close(app); }
});

test('storage follows the deployment default and accepts an explicit PostgreSQL database name', async () => {
  const objectsByKey = new Map();
  const objects = {
    async put(binding, key, value) { objectsByKey.set(key, { binding, value }); },
    async get(_binding, key) { return objectsByKey.get(key)?.value; },
    async remove(_binding, key) { objectsByKey.delete(key); },
  };
  const options = publicationOptions({
    STUDIO_DEFAULT_STORAGE: 's3', STUDIO_ALLOW_USER_STORAGE: '1', STUDIO_S3_ENDPOINT: 'https://objects.example',
    STUDIO_S3_BUCKET: 'deployment-bucket', STUDIO_S3_ACCESS_KEY: 'fixture', STUDIO_S3_SECRET_KEY: 'fixture',
    STUDIO_POSTGRES_STORAGE_HOSTS: 'pg.example.org',
  });
  const app = createServer({ ...options, sqlitePath: ':memory:', objects });
  const url = await listen(app);
  try {
    const health = await (await fetch(url + '/api/health')).json();
    assert.equal(health.defaultStorage, 's3');
    assert.deepEqual(health.storage, ['default', 's3', 'postgres']);
    const input = { client: 'mihomo', config: createPreset('mihomo', 'simple') };
    const pub = await (await post(url + '/api/publish', { ...input, storage: { mode: 'default' } })).json();
    assert.equal(pub.storage, 'default');
    assert.ok([...objectsByKey.values()].some(({ binding }) => binding.bucket === 'deployment-bucket'));
    const update = (databaseUrl) => post(url + '/api/publish', { ...input, storage: { mode: 'postgres', databaseUrl } }, pub.managementToken);
    assert.equal((await update('postgresql://app:fixture@pg.example.org')).status, 400);
    assert.equal((await update('postgresql://app:fixture@unapproved.example.org/custom_db')).status, 400);
    const bound = await update('postgresql://app:fixture%40password@pg.example.org:6543/custom_db?sslmode=require');
    assert.equal(bound.status, 200);
    assert.equal((await bound.json()).storage, 'postgres');
    assert.ok([...objectsByKey.values()].some(({ binding }) =>
      binding.database === 'custom_db' && binding.port === 6543 && binding.password === 'fixture@password'));
    const draft = await (await post(url + '/api/publish/draft', { readToken: pub.readToken }, pub.managementToken)).json();
    assert.equal(draft.storage, 'postgres');
    assert.equal(draft.matches, true);
    assert.equal(draft.binding, undefined);
    assert.ok(!JSON.stringify(draft).includes('fixture@password'));
  } finally { await close(app); }
});

test('the default publication database uses its own URL and exposes only the storage type', async () => {
  const databaseUrl = 'postgresql://studio:fixture@postgres.example.org:5432/releases?sslmode=verify-full';
  const options = publicationOptions({ STUDIO_DEFAULT_DATABASE_URL: databaseUrl, STUDIO_ALLOW_USER_STORAGE: '0' });
  assert.equal(options.driver, 'sqlite');
  assert.equal(options.allowUserStorage, false);
  assert.equal(publicationOptions({}).defaultStorage.type, 'default');
  assert.equal(publicationOptions({ STUDIO_DATABASE_URL: databaseUrl }).driver, 'postgres');
  assert.equal(publicationOptions({}).allowUserStorage, true);
  assert.throws(() => publicationOptions({ STUDIO_DEFAULT_DATABASE_URL: 'postgresql://postgres.example.org' }),
    /STUDIO_DEFAULT_DATABASE_URL/);

  const stored = new Map();
  const objects = {
    async put(binding, key, value) {
      assert.equal(binding.databaseUrl, databaseUrl);
      assert.equal(binding.type, 'postgres');
      stored.set(key, value);
    },
    async get(_binding, key) { return stored.get(key); },
    async remove(_binding, key) { stored.delete(key); },
  };
  const app = createServer({ ...options, sqlitePath: ':memory:', objects });
  const url = await listen(app);
  try {
    const health = await (await fetch(url + '/api/health')).json();
    assert.equal(health.database, 'sqlite');
    assert.equal(health.defaultStorage, 'postgres');
    assert.equal(health.separateDefaultDatabase, true);
    assert.deepEqual(health.storage, ['default']);
    assert.ok(!JSON.stringify(health).includes(databaseUrl));

    const result = await post(url + '/api/publish', { client: 'mihomo', config: createPreset('mihomo', 'simple') });
    assert.equal(result.status, 201);
    const publication = await result.json();
    assert.equal(publication.storage, 'default');
    assert.equal(stored.size, 1);
    assert.equal((await fetch(publication.url)).status, 200);
    assert.equal(stored.size, 2);
    assert.equal((await post(url + '/api/publish/revoke', {}, publication.managementToken)).status, 200);
    await app.cleanup();
    assert.equal(stored.size, 0);
  } finally { await close(app); }
});

test('management token rotation preserves the read link and is rate limited across token changes', async () => {
  const app = createServer({ sqlitePath: ':memory:', managementRotations: 1, managementPerPublication: 5 });
  const url = await listen(app);
  try {
    const body = { client: 'mihomo', config: createPreset('mihomo', 'simple') };
    const pub = await (await post(url + '/api/publish', body)).json();
    const manage = (action, token, data = {}) => post(url + '/api/publish/' + action, data, token);
    const rotated = await manage('rotate-management', pub.managementToken);
    assert.equal(rotated.status, 200);
    const { managementToken } = await rotated.json();
    assert.notEqual(managementToken, pub.managementToken);
    assert.equal((await manage('draft', pub.managementToken)).status, 404);
    const draft = await (await manage('draft', managementToken, { readToken: pub.readToken })).json();
    assert.ok(draft.matches);
    assert.equal(draft.config.templateId, 'simple');
    assert.equal((await fetch(pub.url)).status, 200);
    assert.equal((await manage('rotate-management', managementToken)).status, 429);
    assert.equal((await manage('status', managementToken)).status, 200);
    assert.equal((await manage('status', managementToken)).status, 200);
    assert.equal((await manage('status', managementToken)).status, 429);
  } finally { await close(app); }
});

test('invalid management attempts count toward the per-IP limit', async () => {
  const app = createServer({ sqlitePath: ':memory:', managementPerIp: 2 });
  const url = await listen(app);
  try {
    const body = { client: 'mihomo', config: createPreset('mihomo', 'simple') };
    const pub = await (await post(url + '/api/publish', body)).json();
    assert.equal((await post(url + '/api/publish/draft', {}, 'invalid')).status, 404);
    assert.equal((await post(url + '/api/publish', body, 'invalid')).status, 404);
    assert.equal((await post(url + '/api/publish/draft', {}, pub.managementToken)).status, 429);
  } finally { await close(app); }
});
