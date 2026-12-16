import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server/server.mjs';
import { createPreset } from '../src/server/presets.mjs';
import { openDatabase } from '../src/server/storage/database.mjs';
import { compile } from '../src/shared/compiler.js';
import { createSubGraftStore } from '../src/stores/index.js';

const token = 'm'.repeat(32);
const sources = [{ id: 's', name: 'Test', url: 'https://nodes.example/test' }];
function body(client = 'clash') {
  return { client, config: createPreset(client, 'simple'), sources };
}

async function fixture(t, opts = {}) {
  const db = await openDatabase({ driver: 'sqlite', sqlitePath: ':memory:' });
  const app = createServer({
    sqlitePath: ':memory:', openDatabase: async () => db, refreshMs: 60000,
    request: async () => { throw Error('No upstream'); }, ...opts,
  });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    app.closeAllConnections();
    await new Promise((resolve) => app.close(resolve));
  });
  const base = 'http://127.0.0.1:' + app.address().port;
  const post = async (path, data, management = token) => {
    const response = await fetch(base + '/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(management && { 'X-SubGraft-Management': management }) },
      body: JSON.stringify(data),
    });
    return { status: response.status, ...await response.json() };
  };
  const publish = (data) => post('publish', data);
  const create = (data = body()) => post('publish', { ...data, newManagementToken: token }, null);
  const draft = (extra = {}) => post('publish/draft', { client: 'clash', ...extra });
  const workspace = (extra = {}) => post('publish/workspace', { includeDrafts: true, ...extra });
  return { base, db, post, publish, create, draft, workspace };
}

test('a stale device or concurrent save cannot overwrite an accepted edit', async (t) => {
  const { create, draft, publish } = await fixture(t);
  const first = await create();
  assert.ok(first.revision);
  const a = await draft();
  const b = await draft();
  a.config.ipv6 = false;
  b.config.ipv6 = true;
  const edit = ({ client, config, sources }, expectedRevision) => publish({ client, config, sources, expectedRevision });
  const saved = await edit(a, a.revision);
  assert.equal(saved.status, 200);
  assert.notEqual(saved.revision, first.revision);
  for (const expectedRevision of [b.revision, null]) {
    const stale = await edit(b, expectedRevision);
    assert.equal(stale.status, 409);
    assert.equal(stale.code, 'PUBLICATION_CONFLICT');
  }
  assert.equal((await draft()).config.ipv6, false);
  const race = await Promise.all([a, b].map((d) => edit(d, saved.revision)));
  assert.deepEqual(race.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await draft()).config.ipv6, race[0].status === 200 ? false : true);
});

test('instance revisions survive link rotation but not revoke/recreate, even at v1', async (t) => {
  const { create, draft, workspace, post, publish } = await fixture(t);
  const first = await create();
  const readToken = first.readToken;
  assert.ok((await draft({ knownVersion: 1 })).config);
  assert.ok((await workspace({ knownVersions: { clash: 1 } })).drafts.clash.config);
  const check = async (unchanged, revision = first.revision) => {
    const one = await draft({ readToken, knownVersion: 1, knownRevision: revision });
    const all = await workspace({
      readTokens: { clash: readToken }, knownVersions: { clash: 1 }, knownRevisions: { clash: revision },
    });
    for (const item of [one, all.drafts.clash]) {
      assert.equal(Boolean(item.unchanged), unchanged);
      if (!unchanged) assert.ok(item.config);
    }
  };
  await check(true);
  const rotated = await post('publish/rotate', { client: 'clash' });
  await check(true);
  await check(false, null);
  assert.equal((await draft({ knownVersion: 1, readToken })).unchanged, undefined);
  assert.equal((await workspace({ knownVersions: { clash: 1 }, readTokens: { clash: readToken } })).drafts.clash.unchanged, undefined);
  assert.equal((await draft({ knownVersion: 1, readToken: rotated.readToken })).unchanged, true);
  await post('publish/revoke', { client: 'clash' });
  const next = body();
  next.config.ipv6 = false;
  const created = await publish({ ...next, expectedRevision: null });
  assert.equal(created.version, 1);
  assert.notEqual(created.revision, first.revision);
  await check(false);
  assert.equal((await draft()).config.ipv6, false);
  assert.equal((await publish({ ...body(), expectedRevision: first.revision })).status, 409);
});

for (const batch of [false, true]) {
  for (const remote of [false, true]) {
    test(`${batch ? 'workspace' : 'single'}: coherent ${remote ? 'object' : 'SQLite'} reads during update and revoke`, async (t) => {
      let pause;
      async function gate() {
        if (!pause) return;
        const { entered, resume } = pause;
        pause = null;
        entered.resolve();
        await resume.promise;
      }
      const store = new Map();
      const { db, create, post, draft, workspace, publish } = await fixture(t, remote ? {
        defaultStorage: { type: 's3', endpoint: 'https://storage.example', bucket: 'b', region: 'auto', accessKeyId: 'k', secretAccessKey: 's', defaultStorage: true },
        embeddedStorageType: 's3',
        objects: {
          async put(_, key, value) { store.set(key, value); },
          async get(_, key) { if (key.includes('/config-')) await gate(); return store.get(key); },
          async remove(_, key) { store.delete(key); },
        },
      } : {});
      const first = await create();
      const all = db.all;
      if (!remote) db.all = async (sql, ...params) => {
        if (/SELECT .*config.*FROM subgraft_publication WHERE id (IN|=)/i.test(sql)) await gate();
        return all(sql, ...params);
      };
      const readDuring = async (change) => {
        const entered = Promise.withResolvers();
        const resume = Promise.withResolvers();
        pause = { entered, resume };
        const response = batch ? workspace() : draft();
        try {
          await Promise.race([entered.promise, response.then(() => assert.fail('read finished before gate'))]);
          await change();
        } finally { resume.resolve(); }
        return response;
      };
      const changed = await readDuring(async () => {
        const next = body();
        next.config.ipv6 = false;
        assert.equal((await publish({ ...next, expectedRevision: first.revision })).status, 200);
      });
      const item = batch ? changed.drafts.clash : changed;
      assert.equal(item.version, 2);
      assert.equal(item.config.ipv6, false);
      const revoked = await readDuring(() => post('publish/revoke', { client: 'clash' }));
      if (batch) {
        assert.deepEqual(revoked.clients, []);
        assert.deepEqual(revoked.drafts, {});
      } else {
        assert.equal(revoked.status, 404);
        assert.equal(revoked.code, 'PUBLICATION_NOT_FOUND');
      }
    });
  }
}

test('frontend artifacts bind to the exact snapshot, including traffic and update interval', async (t) => {
  let hits = 0;
  const { post, create, publish, db } = await fixture(t, {
    request: async () => ({
      status: 200, text: 'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#Node' + ++hits,
      headers: { 'profile-update-interval': '8', 'subscription-userinfo': 'upload=4; download=' + hits + '; total=100' },
    }),
  });
  const data = body('singbox');
  const fetchNodes = async () => (await post('source', { client: 'singbox', sources, force: true, allClients: true }, null)).entries[0];
  const old = await fetchNodes();
  const current = await fetchNodes();
  assert.ok(old.snapshotRevision);
  assert.notEqual(current.snapshotRevision, old.snapshotRevision);
  const build = (entry) => ({
    text: JSON.stringify(compile({ ...data.config, nodes: entry.nodes }, 'singbox', { mode: 'full' }).config, null, 2) + '\n',
    info: entry.info, updateInterval: entry.updateInterval,
    sourceStats: [{ id: entry.id, snapshotRevision: entry.snapshotRevision }],
  });
  const stale = await create({ ...data, artifact: build(old) });
  const pull = async () => {
    const response = await fetch(stale.url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('profile-update-interval'), '8');
    assert.match(response.headers.get('subscription-userinfo'), /download=2/);
    const text = await response.text();
    assert.match(text, /Node2/);
    assert.doesNotMatch(text, /Node1/);
    return text;
  };
  const row = async () => (await db.all('SELECT version, built_version FROM subgraft_publication'))[0];
  assert.equal((await row()).built_version, 0);
  const rebuilt = await pull();
  const saved = await publish({ ...data, expectedRevision: stale.revision, artifact: build(current) });
  assert.equal((await row()).built_version, saved.version);
  assert.equal(await pull(), rebuilt);
  await publish({ ...data, expectedRevision: saved.revision, artifact: { text: build(old).text } });
  assert.equal((await row()).built_version, 0);
  assert.equal(await pull(), rebuilt);
  assert.equal(hits, 2);
});

function device(t, base) {
  const store = createSubGraftStore();
  store.state.project.backend = base;
  t.after(() => store.dispose());
  return store;
}

test('store reconnect preserves edits, isolates batch conflicts and only overwrites after confirmation', async (t) => {
  const { base, create, publish, draft } = await fixture(t);
  await create();
  await publish(body('loon'));
  const a = device(t, base);
  const b = device(t, base);
  await a.claimPublication(token);
  await b.claimPublication(token);
  b.cfg.value.ipv6 = true;
  b.cfg.value.logLevel = 'debug';
  b.state.project.clients.loon.logLevel = 'debug';
  b.state.configRevision++;
  const offline = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  await assert.rejects(b.publishConfig(), /offline/);
  offline.mock.restore();
  a.cfg.value.ipv6 = false;
  await a.publishConfig();
  let prompts = 0;
  let approve = false;
  const original = globalThis.confirm;
  globalThis.confirm = () => { prompts++; return approve; };
  t.after(() => {
    if (original) globalThis.confirm = original;
    else delete globalThis.confirm;
  });
  await b.syncWorkspace({ force: true });
  const result = await b.publishAllPublished();
  assert.deepEqual(result.failed.map(({ client }) => client), ['clash']);
  assert.deepEqual(result.updated.map(({ client }) => client), ['loon']);
  assert.equal(prompts, 0);
  await b.syncPublication({ force: true });
  await assert.rejects(b.publishConfig(), { status: 409, code: 'PUBLICATION_CONFLICT' });
  assert.equal(prompts, 1);
  assert.equal((await draft()).config.ipv6, false);
  assert.equal(b.cfg.value.logLevel, 'debug');
  assert.equal(b.hasUnpublishedChanges.value, true);
  approve = true;
  await b.publishConfig();
  assert.equal(prompts, 2);
  assert.equal((await draft()).config.logLevel, 'debug');
  assert.equal(b.hasUnpublishedChanges.value, false);
});

test('clean editors reload content and link as one after a same-version recreation', async (t) => {
  const { base, create, post, publish } = await fixture(t);
  const original = body();
  original.config.ipv6 = true;
  await create(original);
  const a = device(t, base);
  const b = device(t, base);
  await a.claimPublication(token);
  await b.claimPublication(token);
  await post('publish/revoke', { client: 'clash' });
  const replacement = body();
  replacement.config.ipv6 = false;
  const next = await publish({ ...replacement, expectedRevision: null });
  await a.syncPublication({ force: true });
  await b.syncWorkspace({ force: true });
  for (const store of [a, b]) {
    assert.equal(store.cfg.value.ipv6, false);
    assert.equal(store.pullUrl.value, next.url);
    assert.equal(store.hasUnpublishedChanges.value, false);
  }
});

test('store publishes the exact live snapshot metadata from source and draft hydration', async (t) => {
  let requests = 0;
  const { base, db, post } = await fixture(t, {
    request: async () => ({
      status: 200, text: 'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#Version' + ++requests,
      headers: { 'profile-update-interval': '8', 'subscription-userinfo': 'upload=4; download=2; total=100' },
    }),
  });
  const writer = device(t, base);
  writer.state.project.client = 'singbox';
  writer.state.project.clients.singbox = createPreset('singbox', 'simple');
  writer.state.project.subscriptions = structuredClone(sources);
  const url = await writer.publishConfig();
  const verify = async () => {
    const [row] = await db.all('SELECT version, built_version FROM subgraft_publication');
    assert.equal(row.version, row.built_version);
    const response = await fetch(url);
    assert.equal(response.headers.get('profile-update-interval'), '8');
    assert.match(response.headers.get('subscription-userinfo'), /download=2/);
    assert.match(await response.text(), /Version1/);
    assert.equal(requests, 1);
  };
  await verify();
  const synced = await post('publish/draft', { client: 'singbox' }, writer.workspaceToken.value);
  assert.ok(synced.sourceNodes[0].snapshotRevision);
  assert.equal(synced.sourceNodes[0].snapshotRevision, synced.sourceStats[0].snapshotRevision);
  assert.equal(synced.sourceStats[0].updateInterval, 8);
  const reader = device(t, base);
  await reader.claimPublication(writer.workspaceToken.value);
  await reader.publishConfig();
  await verify();
});

test('a conditional update keeps the current link after another device rotates it', async (t) => {
  const { base, create, post, draft } = await fixture(t);
  const first = await create();
  const editor = device(t, base);
  await editor.claimPublication(token);
  editor.cfg.value.logLevel = 'debug';
  const rotated = await post('publish/rotate', { client: 'clash' });
  assert.notEqual(rotated.url, first.url);
  assert.equal(await editor.publishConfig(), rotated.url);
  assert.equal(editor.pullUrl.value, rotated.url);
  assert.equal((await fetch(first.url)).status, 404);
  assert.equal((await fetch(rotated.url)).status, 200);
  const updated = await draft();
  assert.equal(updated.config.logLevel, 'debug');
  assert.equal(updated.version, 2);
});

test('a fresh workspace on the same backend does not inherit the previous workspace revision', async (t) => {
  const { base, create, post, draft } = await fixture(t);
  const initial = await create();
  const editor = device(t, base);
  await editor.claimPublication(token);
  const other = 'w'.repeat(32);
  assert.equal((await post('publish', { ...body('loon'), newManagementToken: other }, null)).status, 201);
  assert.equal((await post('publish/revoke', { client: 'loon' }, other)).status, 200);
  await editor.claimPublication(other);
  const next = await editor.publishConfig();
  assert.notEqual(next, initial.url);
  assert.equal((await post('publish/draft', { client: 'clash' }, other)).url, next);
  assert.equal((await draft()).revision, initial.revision);
});

for (const batch of [false, true]) {
  test((batch ? 'workspace' : 'single') + ': inline draft rechecks access when the workspace token changes before the payload read', async (t) => {
    const { db, create, draft, workspace, post } = await fixture(t);
    await create();
    const all = db.all;
    let rotated = false;
    db.all = async (sql, ...params) => {
      if (!rotated && /SELECT .*config.*FROM subgraft_publication WHERE id IN/i.test(sql)) {
        rotated = true;
        assert.equal((await post('publish/rotate-management', {})).status, 200);
      }
      return all(sql, ...params);
    };
    const result = await (batch ? workspace() : draft());
    assert.ok(rotated);
    assert.equal(result.status, 404);
    assert.equal(result.code, 'PUBLICATION_NOT_FOUND');
    assert.equal(result.config, undefined);
    assert.equal(result.drafts, undefined);
  });
}

test('a clean editor adopts the replacement source and link together after same-version recreation', async (t) => {
  const { base, create, post, publish } = await fixture(t);
  await create();
  const editor = device(t, base);
  await editor.claimPublication(token);
  editor.state.project.clients.singbox.nodes = [
    { tag: 'Old cached node', _subIds: ['s'] },
    { tag: 'My manual node' },
  ];
  await post('publish/revoke', { client: 'clash' });
  const replacement = [{ id: 's', name: 'Other', url: 'https://nodes.example/other' }];
  const next = await publish({ ...body(), sources: replacement, expectedRevision: null });
  await editor.syncWorkspace({ force: true });
  assert.equal(editor.pullUrl.value, next.url);
  const [{ id, name, url }] = editor.state.project.subscriptions;
  assert.deepEqual({ id, name, url }, replacement[0]);
  assert.deepEqual(editor.state.project.clients.singbox.nodes.map((node) => node.tag), ['My manual node']);
  assert.equal(editor.hasUnpublishedChanges.value, false);
});

test('a multi-source fallback does not expose one feed as aggregate metadata', async (t) => {
  const { create } = await fixture(t);
  const data = body('singbox');
  const node = { tag: 'Local', type: 'shadowsocks', server: 'proxy.example', server_port: 443, method: 'aes-128-gcm', password: 'pw' };
  const result = compile({ ...data.config, nodes: [node] }, data.client, { mode: 'full' });
  const saved = await create({
    ...data, sources: [...sources, { id: 'other', name: 'Other', url: 'https://nodes.example/other' }],
    artifact: { text: JSON.stringify(result.config), info: { download: 5, total: 100 }, updateInterval: 8 },
  });
  assert.equal(saved.status, 201);
  const pull = await fetch(saved.url);
  assert.equal(pull.status, 200);
  assert.match(await pull.text(), /Local/);
  assert.equal(pull.headers.get('subscription-userinfo'), null);
  assert.equal(pull.headers.get('profile-update-interval'), null);
});
