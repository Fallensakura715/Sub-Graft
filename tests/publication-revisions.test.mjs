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

for (const refreshMs of [60000, 0]) {
  test('inline subscription edits follow their exact snapshot and cache policy, refreshMs=' + refreshMs, async (t) => {
    let hits = 0;
    const { base, db, post } = await fixture(t, {
      refreshMs,
      request: async () => ({
        status: 200, text: 'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#Upstream' + ++hits,
        headers: { 'profile-update-interval': '8', 'subscription-userinfo': 'upload=4; download=' + hits + '; total=100' },
      }),
    });
    const writer = device(t, base);
    writer.state.project.client = 'singbox';
    writer.state.project.clients.singbox = createPreset('singbox', 'simple');
    writer.state.project.subscriptions = structuredClone(sources);
    const url = await writer.publishConfig();
    const observer = device(t, base);
    await observer.claimPublication(writer.workspaceToken.value);
    const file = () => writer.nodeFileContent('singbox', { index: 0 }).text;
    await writer.saveNodesFromEditor(file().replace('Upstream1', 'Edit1'), 0);
    await writer.saveNodesFromEditor(file().replace('Edit1', 'Edited'), 0);
    assert.ok(writer.undo());
    assert.match(file(), /Edit1/);
    assert.ok(writer.redo());
    assert.equal(await writer.publishConfig(), url);
    const pull = async (name, count) => {
      const response = await fetch(url);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('profile-update-interval'), '8');
      assert.match(response.headers.get('subscription-userinfo'), new RegExp('download=' + count));
      const config = await response.json();
      assert.deepEqual(config.outbounds.filter(({ type }) => type === 'shadowsocks').map(({ tag }) => tag), [name]);
      assert.equal(hits, count);
    };
    if (refreshMs === 0) {
      await pull('Upstream2', 2);
      return;
    }
    await pull('Edited', 1);
    await observer.syncWorkspace({ force: true });
    assert.match(observer.nodeFileContent('singbox', { index: 0 }).text, /Edited/);
    assert.equal(observer.hasUnpublishedChanges.value, false);
    const reader = device(t, base);
    await reader.claimPublication(writer.workspaceToken.value);
    assert.match(reader.nodeFileContent('singbox', { index: 0 }).text, /Edited/);
    await reader.publishConfig();
    await pull('Edited', 1);
    // A newer upstream revision, not the draft's old edited copy, now wins.
    await post('source', { client: 'singbox', sources, force: true }, null);
    await pull('Upstream2', 2);
    await reader.publishConfig();
    await pull('Upstream2', 2);
    await db.all('UPDATE subgraft_source_snapshot SET updated = ?', Date.now() - 90000);
    await pull('Upstream3', 3);
  });
}

for (const client of ['clash', 'loon', 'quantumultx', 'shadowrocket']) {
  test(client + ': a temporary static publish preserves edits only for the same upstream snapshot', async (t) => {
    let hits = 0;
    const { base, post } = await fixture(t, { request: async () => ({
      status: 200, headers: {}, text: 'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#Upstream' + ++hits,
    }) });
    const setInline = (store, enabled) => client === 'shadowrocket'
      ? store.setExcludeSubscriptionNodes(!enabled) : store.setInlineNodes(enabled);
    const file = (store) => store.nodeFileContent(client, { index: 0, editing: true }).text;
    const writer = device(t, base);
    writer.state.project.client = client;
    writer.state.project.clients[client] = createPreset(client, 'simple');
    writer.state.project.subscriptions = structuredClone(sources);
    setInline(writer, true);
    const url = await writer.publishConfig();
    const pull = async () => {
      const response = await fetch(url);
      assert.equal(response.status, 200);
      return response.text();
    };
    await writer.saveNodesFromEditor(file(writer).replace('Upstream1', 'Edited'), 0);
    await writer.publishConfig();
    assert.match(await pull(), /Edited/);
    setInline(writer, false);
    await writer.publishConfig();
    assert.doesNotMatch(await pull(), /Edited|Upstream1/);
    const reader = device(t, base);
    await reader.claimPublication(writer.workspaceToken.value);
    setInline(reader, true);
    assert.match(file(reader), /Edited/);
    assert.equal(await reader.publishConfig(), url);
    assert.match(await pull(), /Edited/);
    assert.equal(hits, 1);
    await post('source', { client, sources, force: true }, null);
    assert.match(await pull(), /Upstream2/);
    assert.equal(hits, 2);
  });
}

test('refreshing one of two feeds rebuilds the other from its own edit until that feed changes', async (t) => {
  const second = { id: 'two', name: 'Other', url: 'https://nodes.example/two' };
  let hits = 0;
  const { base, post } = await fixture(t, { request: async (url) => {
    ++hits;
    const other = String(url).endsWith('/two');
    const tag = other ? 'Other' : 'First';
    return { status: 200, headers: {}, text: 'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:' + (other ? 444 : 443) + '#' + tag };
  } });
  const writer = device(t, base);
  writer.state.project.client = 'singbox';
  writer.state.project.clients.singbox = createPreset('singbox', 'simple');
  writer.state.project.subscriptions = structuredClone([...sources, second]);
  const url = await writer.publishConfig();
  const file = writer.nodeFileContent('singbox', { index: 0 }).text;
  await writer.saveNodesFromEditor(file.replace('First', 'Edited'), 0);
  await writer.publishConfig();
  for (const [source, tag] of [[second, 'Edited'], [sources[0], 'First']]) {
    await post('source', { client: 'singbox', sources: [source], force: true }, null);
    const config = await (await fetch(url)).json();
    assert.deepEqual(config.outbounds.filter(({ type }) => type === 'shadowsocks').map(({ tag }) => tag), [tag, 'Other']);
  }
  assert.equal(hits, 4);
});

for (const mode of ['syncPublication', 'syncWorkspace']) {
  test(mode + ': undo after adopting remote settings only reverses the next local change', async (t) => {
    const { base, create, publish } = await fixture(t);
    const original = body();
    original.config.ipv6 = true;
    const first = await create(original);
    const store = device(t, base);
    await store.claimPublication(token);
    store.cfg.value.logLevel = 'debug';
    store.save();
    assert.ok(store.undo());
    assert.ok(store.state.canUndo && store.state.canRedo);
    await store[mode]({ force: true });
    assert.ok(store.state.canUndo && store.state.canRedo, 'unchanged sync must preserve history');
    const same = await publish({ ...original, expectedRevision: first.revision });
    await store[mode]({ force: true });
    assert.ok(store.state.canUndo && store.state.canRedo, 'new revision with identical content must preserve history');
    original.config.ipv6 = false;
    assert.equal((await publish({ ...original, expectedRevision: same.revision })).status, 200);
    await store[mode]({ force: true });
    assert.equal(store.cfg.value.ipv6, false);
    assert.equal(store.redo(), false, 'redo cannot restore an obsolete snapshot');
    assert.equal(store.undo(), false, 'undo cannot cross the remote change');
    store.cfg.value.general.tcpConcurrent = true;
    store.save({ markCustom: true });
    assert.ok(store.undo());
    assert.equal(store.cfg.value.general.tcpConcurrent, false);
    assert.equal(store.cfg.value.ipv6, false);
    assert.equal(store.hasUnpublishedChanges.value, false);
    assert.equal(store.undo(), false);
    assert.ok(store.redo());
    assert.equal(store.cfg.value.ipv6, false);
    assert.equal(store.cfg.value.general.tcpConcurrent, true);
  });
}

test('sync of an inactive client retains pending local typing and records it in the new baseline', async (t) => {
  const { base, create, publish } = await fixture(t);
  await create();
  await publish(body('loon'));
  const store = device(t, base);
  await store.claimPublication(token);
  const remote = body('loon');
  remote.config.logLevel = 'debug';
  await publish(remote);
  const previous = store.cfg.value.general.ntpServer;
  store.cfg.value.general.ntpServer = 'fixture.example';
  store.saveTyping('ntpServer');
  await store.syncWorkspace({ force: true });
  assert.equal(store.cfg.value.general.ntpServer, 'fixture.example');
  assert.equal(store.state.project.clients.loon.logLevel, 'debug');
  assert.ok(store.hasUnpublishedChanges.value);
  store.cfg.value.general.tcpConcurrent = true;
  store.save();
  assert.ok(store.undo());
  assert.equal(store.cfg.value.general.ntpServer, 'fixture.example');
  assert.equal(store.state.project.clients.loon.logLevel, 'debug');
  assert.ok(store.undo(), 'pending Clash typing must remain independently undoable');
  assert.equal(store.cfg.value.general.ntpServer, previous);
  assert.equal(store.state.project.clients.loon.logLevel, 'debug');
  assert.equal(store.undo(), false);
  assert.ok(store.redo());
  assert.equal(store.cfg.value.general.ntpServer, 'fixture.example');
  assert.equal(store.state.project.clients.loon.logLevel, 'debug');
});

test('sync rebases both stacks without reviving older settings or subscriptions', async (t) => {
  const { base, create, publish } = await fixture(t);
  await create();
  await publish(body('loon'));
  const store = device(t, base);
  await store.claimPublication(token);
  const next = [...sources, { id: 'extra', name: 'Second', url: 'https://nodes.example/second' }];
  store.cfg.value.logLevel = 'debug';
  store.save();
  store.cfg.value.logLevel = 'warning';
  store.save();
  assert.ok(store.undo());
  const remote = body('loon');
  remote.config.logLevel = 'debug';
  await publish({ ...remote, sources: next });
  await store.syncWorkspace({ force: true });
  remote.config.general.testTimeout = 9;
  await publish({ ...remote, sources: next });
  await store.syncWorkspace({ force: true });
  for (const [operation, level] of [['redo', 'warning'], ['undo', 'debug'], ['undo', 'info']]) {
    assert.ok(store[operation](), operation);
    assert.equal(store.cfg.value.logLevel, level);
    assert.equal(store.state.project.clients.loon.logLevel, 'debug');
    assert.equal(store.state.project.clients.loon.general.testTimeout, 9);
    assert.deepEqual(store.state.project.subscriptions.map(({ id }) => id), ['s', 'extra']);
    assert.equal(store.hasUnpublishedChangesFor('loon'), false);
  }
  assert.equal(store.undo(), false);
});

test('syncing Loon leaves the undo of a published sing-box node edit intact', async (t) => {
  const { base, create, publish } = await fixture(t, {
    request: async () => ({ status: 200, headers: {}, text: 'ss://YWVzLTEyOC1nY206cGFzcw@proxy.example:443#Upstream' }),
  });
  await create(body('singbox'));
  await publish(body('loon'));
  const store = device(t, base);
  store.state.project.client = 'singbox';
  await store.claimPublication(token);
  await store.ensureSubscriptionNodes();
  const file = () => store.nodeFileContent('singbox', { index: 0 }).text;
  await store.saveNodesFromEditor(file().replace('Upstream', 'First'), 0);
  await store.saveNodesFromEditor(file().replace('First', 'Second'), 0);
  await store.publishConfig();
  const remote = body('loon');
  remote.config.logLevel = 'debug';
  await publish(remote);
  await store.syncWorkspace({ force: true });
  assert.equal(store.state.project.clients.loon.logLevel, 'debug');
  assert.match(file(), /Second/);
  assert.ok(store.undo());
  assert.match(file(), /First/);
  assert.equal(store.state.project.clients.loon.logLevel, 'debug');
  assert.ok(store.redo());
  assert.match(file(), /Second/);
});

for (const first of ['clash', 'loon']) {
  test('workspace sync checks shared additions against the pre-merge state, first: ' + first, async (t) => {
    const { base, create, publish } = await fixture(t);
    const clients = [first, first === 'clash' ? 'loon' : 'clash'];
    await create(body(clients[0]));
    await publish(body(clients[1]));
    const store = device(t, base);
    await store.claimPublication(token);
    const next = [...sources, { id: 'new', name: 'Other', url: 'https://nodes.example/other' }];
    for (const client of clients) {
      const item = body(client);
      item.config.logLevel = 'debug';
      assert.equal((await publish({ ...item, sources: next })).status, 200);
    }
    await store.syncWorkspace({ force: true });
    assert.deepEqual(store.state.project.subscriptions.map(({ id }) => id), ['s', 'new']);
    for (const client of clients) {
      assert.equal(store.state.project.clients[client].logLevel, 'debug');
      assert.equal(store.hasUnpublishedChangesFor(client), false);
    }
    assert.deepEqual(await store.publishAllPublished(), { updated: [], failed: [] });
  });
}

test('workspace sync still protects a real local edit made while the response is pending', async (t) => {
  const { base, create, publish } = await fixture(t);
  await create(body());
  await publish(body('loon'));
  const store = device(t, base);
  await store.claimPublication(token);
  for (const client of ['clash', 'loon']) {
    const item = body(client);
    item.config.logLevel = 'debug';
    await publish({ ...item, sources: [...sources, { id: 'new', name: 'Other', url: 'https://nodes.example/other' }] });
  }
  const sync = store.syncWorkspace({ force: true });
  store.state.project.clients.loon.logLevel = 'warning';
  store.save({ editedClient: 'loon' });
  await sync;
  assert.equal(store.cfg.value.logLevel, 'debug');
  assert.equal(store.state.project.clients.loon.logLevel, 'warning');
  assert.ok(store.hasUnpublishedChangesFor('loon'));
  await assert.rejects(store.publishConfig(undefined, undefined, { client: 'loon', silent: true }), { status: 409 });
});

test('a pending node import cannot bind to a different feed or a newer refresh', async (t) => {
  const store = device(t, 'https://backend.example.invalid');
  store.state.project.client = 'singbox';
  store.state.project.subscriptions = structuredClone(sources);
  const source = store.state.project.subscriptions[0];
  const response = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async () => {
    await response.promise;
    return Response.json({ nodes: [{ tag: 'Old' }] });
  });
  const pending = store.saveNodesFromEditor('synthetic', 0, { inputFormat: 'uri' });
  source.liveNodesByClient = { singbox: [{ tag: 'New' }] };
  response.resolve();
  await assert.rejects(pending, /订阅节点已变化|Subscription nodes changed/);
  assert.equal(source.liveNodesByClient.singbox[0].tag, 'New');
  const second = store.saveNodesFromEditor('synthetic', 0, { inputFormat: 'uri' });
  source.url = 'https://nodes.example/another';
  await assert.rejects(second, /订阅节点已变化|Subscription nodes changed/);
  assert.equal(source.nodesByClient, undefined);
});
