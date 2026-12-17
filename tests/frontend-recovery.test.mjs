import test from "node:test";
import assert from "node:assert/strict";
import { computed, ref } from "vue";
import YAML from "yaml";
import { saveNodeDraft } from "../src/utils/node-draft.js";
import { createSubGraftStore } from "../src/stores/index.js";
import { createPreset } from "../src/server/presets.mjs";
import { newProject, validateProject } from "../src/shared/model.js";

const registryKey = "subgraft-publications-v2";
const projectKey = "subgraft-v1";
const source = { id: "one", name: "One", url: "https://one.example/feed" };
const node = { name: "Proxy A", type: "socks5", server: "node.example", port: 1234 };

function fixture(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map();
  const blocked = new Set();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      if (blocked.has(key)) throw Error("quota");
      data.set(key, value);
    },
    removeItem: (key) => data.delete(key),
  } });
  const stores = [];
  t.after(() => {
    for (const store of stores) store.dispose();
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  function open() {
    const store = createSubGraftStore();
    stores.push(store);
    return store;
  }
  return { open, data, blocked };
}

test("exporting full after editing a template downloads the current provider and edits", async (t) => {
  const store = fixture(t).open();
  store.state.project.clients.clash = createPreset("clash", "simple");
  store.saveSource(-1, source);
  await store.generatePreview("template");
  const edit = await store.savePreviewEdit(store.state.previewDraft.replace("log-level: info", "log-level: debug"));
  assert.deepEqual(edit.errors, []);
  let blob;
  const anchor = { click() {} };
  t.mock.method(URL, "createObjectURL", (file) => { blob = file; return "blob:fixture"; });
  globalThis.document = { createElement: () => anchor };
  t.after(() => { delete globalThis.document; });
  await store.exportPreview("full");
  const file = YAML.parse(await blob.text());
  assert.equal(anchor.download, "clash-full.yaml");
  assert.equal(file["log-level"], "debug");
  assert.ok(Object.values(file["proxy-providers"]).some(({ url }) => url === source.url));
  store.cfg.value.logLevel = "warning";
  store.state.configRevision++;
  assert.throws(() => store.downloadConfig());
  await store.exportPreview("full");
  assert.equal(YAML.parse(await blob.text())["log-level"], "warning");
});

test("preference switch and slow hydration commit project and pending set together, even across a failed write", async (t) => {
  const { open, blocked, data } = fixture(t);
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async () => Response.json(await gate.promise));
  const store = open();
  store.switchUiClient("loon", { deferSave: true });
  store.prefs.value.defaultClient = "loon";
  store.savePrefs();
  const before = data.get(projectKey);
  const reopened = open();
  const pending = reopened.hydrateInitialPreset("loon");
  blocked.add(projectKey);
  gate.resolve(createPreset("loon", "simple"));
  assert.ok(await pending);
  await store.hydrateInitialPreset("loon");
  assert.equal(data.get(projectKey), before);
  assert.equal(store.hasUnsavedDraft(), true);
  blocked.clear();
  store.flushPersist();
  const after = open();
  assert.ok(after.state.project.clients.loon.rules.length);
  assert.equal(await after.hydrateInitialPreset("loon"), false);
  after.state.project.clients.loon.rules = [];
  after.save({ immediatePersist: true, editedClient: "loon" });
  const empty = open();
  assert.equal(await empty.hydrateInitialPreset("loon"), false);
  assert.deepEqual(empty.state.project.clients.loon.rules, []);
});

for (const operation of ["rotate-management", "publish", "claim"]) {
  test(operation + " preserves a server token through a failed local write; retry is local only", async (t) => {
    const { open, data, blocked } = fixture(t);
    const old = "o".repeat(32);
    const token = "n".repeat(32);
    const url = "https://backend.example/s/" + "s".repeat(32);
    if (operation === "rotate-management") {
      data.set(registryKey, JSON.stringify({
        [JSON.stringify(["workspace", ""])]: { managementToken: old },
        [JSON.stringify(["clash", ""])]: { managementToken: old, url },
      }));
    }
    const store = open();
    store.state.project.clients.clash = createPreset("clash", "simple");
    store.state.project.subscriptions = [source];
    const requests = t.mock.method(globalThis, "fetch", async (path) => {
      if (path.endsWith("/workspace")) return Response.json({ clients: ["clash"], drafts: [
        { client: "clash", config: createPreset("clash", "simple"), sources: [], url },
      ] });
      return Response.json({ managementToken: token, url, workspace: true });
    });
    blocked.add(registryKey);
    if (operation === "rotate-management") await store.manage(operation);
    if (operation === "publish") await store.publishConfig();
    if (operation === "claim") await store.claimPublication(token);
    assert.equal(store.workspaceToken.value, token);
    assert.equal(store.hasUnsavedDraft(), true);
    assert.equal(store.hasVolatileDraft(), true);
    assert.equal(store.pendingRegistry.value[0].managementToken, token);
    await assert.rejects(store.manage("rotate-management"));
    await assert.rejects(store.claimPublication("d".repeat(32)));
    assert.equal(store.pendingRegistry.value[0].managementToken, token);
    const other = JSON.stringify(["workspace", "https://other.example"]);
    data.set(registryKey, JSON.stringify({ ...JSON.parse(data.get(registryKey) || "{}"), [other]: { managementToken: old } }));
    assert.equal(store.retryRegistrySave().saved, false);
    store.reloadPublicationRecords();
    assert.equal(store.workspaceToken.value, token);
    blocked.clear();
    assert.equal(store.retryRegistrySave().saved, true);
    assert.deepEqual(store.pendingRegistry.value, []);
    assert.equal(store.hasUnsavedDraft(), false);
    assert.equal(open().record.value.managementToken, token);
    assert.equal(JSON.parse(data.get(registryKey))[other].managementToken, old);
    if (operation === "publish") assert.deepEqual(JSON.parse(data.get("subgraft-pending-tokens-v1")), {});
    assert.equal(requests.mock.calls.length, 1);
  });
}

test("a computed single-source node file follows initial fetch, edits, source selection and clearing", async (t) => {
  const store = fixture(t).open();
  store.setInlineNodes(true);
  store.state.project.subscriptions = [{ ...source }, { ...source, id: "two", url: "", name: "Two" }];
  t.mock.method(globalThis, "fetch", async (path) => path.endsWith("/health")
    ? Response.json({ ok: true, version: 2 })
    : Response.json({ entries: [{ id: source.id, nodes: [node] }] }));
  const index = ref(0);
  const file = computed(() => store.nodeFileContent("clash", { index: index.value }));
  assert.equal(file.value.localCount, 0);
  await store.ensureSubscriptionNodes();
  assert.equal(file.value.localCount, 1);
  await store.saveNodesFromEditor(file.value.text.replace("Proxy A", "Proxy B"), 0);
  assert.equal(YAML.parse(file.value.text).proxies[0].name, "Proxy B");
  index.value = 1;
  assert.equal(file.value.localCount, 0);
  index.value = 0;
  await store.saveNodesFromEditor("", 0);
  assert.equal(file.value.localCount, 0);
});

test("full backup preserves unopened clients and client-specific native manual files", async (t) => {
  const { open } = fixture(t);
  t.mock.method(globalThis, "fetch", async (path) => Response.json(createPreset(path.split("/").at(-1).split("-")[0], "simple")));
  const store = open();
  await store.hydrateInitialPreset("clash");
  store.cfg.value.nodes = [node];
  const restored = open();
  restored.importBackupText(store.createBase64Backup());
  const file = restored.nodeFileContent("clash", { manualOnly: true });
  assert.equal(file.mode, "manual");
  assert.deepEqual(YAML.parse(file.text).proxies, [node]);
  assert.equal(restored.nodeFileContent("loon", { manualOnly: true }).localCount, 0);
  assert.ok(await restored.hydrateInitialPreset("xray"));
  assert.ok(restored.state.project.clients.xray.rules.length);
  restored.importParsedBackup(newProject());
  assert.equal(await restored.hydrateInitialPreset("xray"), false);
  assert.equal(restored.state.project.clients.xray.rules.length, 0);
});

test("typing invalidates an outstanding preset request before history debounce", async (t) => {
  const store = fixture(t).open();
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async () => Response.json(await gate.promise));
  const pending = store.chooseTemplate("routing");
  store.cfg.value.snifferHttpPorts = "4321";
  store.saveTyping("sniffer");
  gate.resolve(createPreset("clash", "routing"));
  await pending;
  assert.equal(store.cfg.value.snifferHttpPorts, "4321");
  await store.chooseTemplate("routing");
  assert.ok(store.undo());
  assert.equal(store.cfg.value.snifferHttpPorts, "4321");
});

test("source dirtiness follows undo/redo and a new published baseline", async (t) => {
  const store = fixture(t).open();
  store.saveSource(-1, source);
  assert.ok(store.undo());
  assert.equal(store.state.editedSources.size, 0);
  assert.equal(store.hasVolatileDraft(), false);
  assert.ok(store.redo());
  assert.ok(store.state.editedSources.size);
  assert.equal(store.hasVolatileDraft(), true);
  t.mock.method(globalThis, "fetch", async () => Response.json({ managementToken: "m".repeat(32), url: "https://backend.example/s/test" }));
  await store.publishConfig();
  assert.equal(store.hasVolatileDraft(), false);
  assert.ok(store.undo());
  assert.ok(store.state.editedSources.size);
  assert.ok(store.redo());
  assert.equal(store.state.editedSources.size, 0);
  assert.equal(store.hasVolatileDraft(), false);
});

test("NFC names retain 80 UTF-16 units and reserve only the actual duplicate suffix", () => {
  const project = newProject();
  const prefix = "名".repeat(74);
  const full = prefix + "123🚀x";
  project.subscriptions = [prefix + "a", prefix + "b", full, full, "e\u0301", "É"].map((name, i) => ({ id: String(i), name }));
  assert.deepEqual(validateProject(project).subscriptions.map((s) => s.name),
    [prefix + "a", prefix + "b", full, prefix + "123 2", "é", "É 2"]);
});

test("manual file saves keep subsequent edits dirty while a commit is in flight", async () => {
  const gate = Promise.withResolvers();
  const editor = {
    manualOnly: true, text: ref("A"), viewClient: ref("clash"),
    baseline: ref("old"), nodeFile: ref({ text: "old" }),
    commit(text, index, opts) {
      assert.equal(text, "A");
      assert.equal(opts.closeModal, false);
      assert.equal(opts.manualOnly, true);
      return gate.promise;
    },
  };
  const pending = saveNodeDraft(editor);
  editor.text.value = "B";
  editor.nodeFile.value.text = "normalized A";
  gate.resolve();
  assert.equal(await pending, false);
  assert.equal(editor.text.value, "B");
  assert.equal(editor.baseline.value, "normalized A");
});

test("manual-only edits on a remote client preserve subscription ownership, other clients and delivery mode", async (t) => {
  const store = fixture(t).open();
  const project = store.state.project;
  project.subscriptions = [{ ...source }];
  project.clients.clash.nodes = [
    { ...node, _subIds: ["one", "__manual__"] },
    { ...node, name: "Subscription only", _subIds: ["one"] },
  ];
  const other = { tag: "Proxy A", type: "socks", server: node.server, server_port: node.port };
  project.clients.singbox.nodes = [other];
  t.mock.method(globalThis, "fetch", () => assert.fail("native manual editing must not hydrate subscriptions"));
  const manual = () => store.nodeFileContent("clash", { manualOnly: true, editing: true });
  const options = { mode: "view", client: "clash", manualOnly: true, closeModal: false };
  assert.deepEqual(YAML.parse(manual().text), { proxies: [node] });
  await store.saveNodesFromEditor(manual().text.replace("Proxy A", "Edited"), undefined, options);
  assert.equal(store.nodeFileContent("clash").mode, "remote");
  assert.ok(store.nodeFileContent("clash").text.includes(source.url));
  assert.equal(YAML.parse(manual().text).proxies[0].name, "Edited");
  await store.saveNodesFromEditor("", undefined, options);
  assert.equal(manual().localCount, 0);
  assert.deepEqual(project.clients.singbox.nodes, [other]);
  assert.deepEqual(project.clients.clash.nodes.map((n) => [n.name, n._subIds]), [
    ["Proxy A", ["one"]], ["Subscription only", ["one"]],
  ]);
});

test("a combined inline node file reads the saved text back before the editor resets its baseline", async (t) => {
  const store = fixture(t).open();
  store.setInlineNodes(true);
  store.cfg.value.nodes = [node];
  const nodeFile = computed(() => store.nodeFileContent("clash"));
  const baseline = ref(nodeFile.value.text);
  const text = ref(baseline.value.replace("Proxy A", "Proxy B"));
  assert.equal(await saveNodeDraft({
    text, baseline, nodeFile, viewClient: ref("clash"),
    commit: store.saveNodesFromEditor,
  }), true);
  assert.equal(store.cfg.value.nodes[0].name, "Proxy B");
  assert.equal(YAML.parse(text.value).proxies[0].name, "Proxy B");
  assert.equal(baseline.value, text.value);
  await store.saveNodesFromEditor("", undefined, { mode: "view" });
  assert.equal(nodeFile.value.localCount, 0);
});

test("source changes and node delivery mode do not commit an empty preset while it is loading", async (t) => {
  const { open, data } = fixture(t);
  const store = open();
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async () => Response.json(await gate.promise));
  const pending = store.hydrateInitialPreset();
  store.saveSource(-1, source);
  store.setInlineNodes(true);
  assert.ok(JSON.parse(data.get(projectKey)).hydration.pending.includes("clash"));
  gate.resolve(createPreset("clash", "simple"));
  assert.equal(await pending, true);
  assert.equal(store.state.project.subscriptions[0].url, source.url);
  const reopened = open();
  assert.ok(reopened.cfg.value.rules.length);
  assert.equal(reopened.cfg.value.inlineNodes, true);
});

test("undo during preset loading resumes hydration for the restored project, not the discarded one", async (t) => {
  const store = fixture(t).open();
  const gate = Promise.withResolvers();
  const requests = t.mock.method(globalThis, "fetch", async () => Response.json(await gate.promise));
  const original = store.hydrateInitialPreset();
  store.cfg.value.logLevel = "debug";
  store.save();
  assert.equal(store.undo(), true);
  gate.resolve(createPreset("clash", "simple"));
  assert.equal(await original, false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(store.cfg.value.rules.length);
  assert.equal(requests.mock.calls.length, 1);
  assert.equal(store.redo(), true);
  assert.equal(store.cfg.value.logLevel, "debug");
});

test("publishing without changing config keeps the displayed preview editable", async (t) => {
  const store = fixture(t).open();
  store.state.project.clients.clash = createPreset("clash", "simple");
  store.saveSource(-1, source);
  t.mock.method(globalThis, "fetch", async () => Response.json({ managementToken: "m".repeat(32), workspace: true }));
  await store.generatePreview("full");
  await store.publishConfig();
  const next = store.state.previewDraft.replace("log-level: info", "log-level: debug");
  assert.deepEqual((await store.savePreviewEdit(next)).errors, []);
  assert.equal(store.cfg.value.logLevel, "debug");
});

test("rotation retains the new token if local records disappear before the response", async (t) => {
  const { data, open } = fixture(t);
  const old = "o".repeat(32);
  const token = "n".repeat(32);
  const url = "https://backend.example/s/" + "s".repeat(32);
  data.set(registryKey, JSON.stringify({
    [JSON.stringify(["workspace", ""])]: { managementToken: old },
    [JSON.stringify(["clash", ""])]: { managementToken: old, url },
  }));
  const store = open();
  t.mock.method(globalThis, "fetch", async () => {
    data.delete(registryKey);
    return Response.json({ managementToken: token, url });
  });
  await store.manage("rotate-management");
  assert.equal(store.workspaceToken.value, token);
  assert.equal(open().record.value.managementToken, token);
});

test("manual-only node files use the native serializer for sing-box endpoints", async (t) => {
  const store = fixture(t).open();
  store.state.project.clients.singbox.nodes = [
    { tag: "Manual endpoint", type: "wireguard", _singboxEndpoint: true },
  ];
  const config = JSON.parse(store.nodeFileContent("singbox", { manualOnly: true }).text);
  assert.deepEqual(config.outbounds, []);
  assert.equal(config.endpoints[0].tag, "Manual endpoint");
  assert.equal(config.endpoints[0]._singboxEndpoint, undefined);
});

async function startDelayedPublish(t) {
  const store = fixture(t).open();
  store.state.project.clients.clash = createPreset("clash", "simple");
  store.markClientHydrated("clash");
  store.saveSource(-1, source);
  const sent = Promise.withResolvers();
  const response = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async () => {
    sent.resolve();
    return Response.json(await response.promise);
  });
  const publishing = store.publishConfig();
  await sent.promise;
  return {
    store,
    finish() {
      response.resolve({ managementToken: "m".repeat(32), url: "https://backend.example/s/test" });
      return publishing;
    },
  };
}

test("undo while publishing keeps the local removal dirty after the receipt arrives", async (t) => {
  const { store, finish } = await startDelayedPublish(t);
  assert.ok(store.undo());
  assert.equal(store.state.project.subscriptions.length, 0);
  await finish();
  assert.equal(store.hasUnpublishedChanges.value, true);
  assert.equal(store.hasVolatileDraft(), true);
  assert.ok(store.redo());
  assert.equal(store.hasVolatileDraft(), false);
});

test("undo after a delayed publish compares sources with the submitted snapshot", async (t) => {
  const { store, finish } = await startDelayedPublish(t);
  store.saveSource(0, { ...source, url: "https://one.example/changed" });
  await finish();
  assert.equal(store.hasVolatileDraft(), true);
  assert.ok(store.undo());
  assert.equal(store.hasUnpublishedChanges.value, false);
  assert.equal(store.hasVolatileDraft(), false);
  assert.ok(store.redo());
  assert.equal(store.hasVolatileDraft(), true);
});

test("a failed registry read never overwrites another backend's saved token", async (t) => {
  const { open, data } = fixture(t);
  const store = open();
  const other = JSON.stringify(["workspace", "https://other.example"]);
  const original = JSON.stringify({ [other]: { managementToken: "o".repeat(32) } });
  data.set(registryKey, original);
  const read = t.mock.method(localStorage, "getItem", (key) => {
    if (key === registryKey) throw Error("read unavailable");
    return data.get(key) ?? null;
  });
  const token = "m".repeat(32);
  const requests = t.mock.method(globalThis, "fetch", async () => Response.json({ clients: [] }));
  await store.claimPublication(token);
  assert.equal(store.state.registryDirty, true);
  assert.equal(store.pendingRegistry.value[0].managementToken, token);
  assert.equal(data.get(registryKey), original);
  read.mock.restore();
  assert.equal(store.retryRegistrySave().saved, true);
  assert.equal(JSON.parse(data.get(registryKey))[other].managementToken, "o".repeat(32));
  assert.equal(open().workspaceToken.value, token);
  assert.equal(requests.mock.calls.length, 1);
});

test("a stale tab can hydrate a pending preset without replacing a newer workspace snapshot", async (t) => {
  const { open, data } = fixture(t);
  const first = open();
  first.state.project.clients.clash = createPreset("clash", "simple");
  first.save({ immediatePersist: true });

  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async () => Response.json(await gate.promise));
  const second = open();
  second.switchClient("loon");
  const loading = second.hydrateInitialPreset("loon");
  first.state.project.clients.loon.inlineNodes = true;
  first.state.project.clients.loon.remoteProviders = { fixture: { fastOpen: "true" } };
  await first.generatePreview("full");
  await first.savePreviewEdit(first.state.previewDraft.replace("log-level: info", "log-level: debug"));
  assert.equal(JSON.parse(data.get(projectKey)).clients.clash.logLevel, "debug");

  gate.resolve(createPreset("loon", "simple"));
  assert.equal(await loading, true);
  second.flushPersist();
  const stored = JSON.parse(data.get(projectKey));
  assert.equal(stored.clients.clash.logLevel, "debug");
  assert.equal(stored.client, "clash");
  assert.ok(stored.clients.loon.rules.length);
  assert.equal(stored.clients.loon.inlineNodes, true);
  assert.deepEqual(stored.clients.loon.remoteProviders, { fixture: { fastOpen: "true" } });
  assert.ok(!stored.hydration.pending.includes("loon"));
  assert.ok(stored.hydration.pending.includes("singbox"));
  assert.equal(open().state.project.clients.clash.logLevel, "debug");
});

test("a late preset never restores a client edited elsewhere, even when retrying storage", async (t) => {
  const { open, data, blocked } = fixture(t);
  const first = open();
  first.savePrefs();
  const second = open();
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async () => Response.json(await gate.promise));
  const loading = second.hydrateInitialPreset("loon");
  blocked.add(projectKey);
  gate.resolve(createPreset("loon", "simple"));
  assert.ok(await loading);
  assert.equal(second.hasUnsavedDraft(), true);
  blocked.clear();
  first.state.project.clients.loon.logLevel = "debug";
  first.save({ editedClient: "loon", immediatePersist: true });
  const edited = data.get(projectKey);
  second.flushPersist();
  assert.equal(data.get(projectKey), edited);
  assert.equal(second.hasUnsavedDraft(), false);
});

test("home preview saves across unrelated preset and remote node loads, but not provider changes", async (t) => {
  const store = fixture(t).open();
  store.state.project.clients.clash = createPreset("clash", "simple");
  store.markClientHydrated("clash");
  store.saveSource(-1, source);
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async (path) => {
    if (path.endsWith("/health")) return Response.json({ ok: true, version: 2 });
    if (path.endsWith("/api/source")) return Response.json({ entries: [
      { id: store.state.project.subscriptions[0].id, nodes: [node], warnings: ["fixture"] },
    ] });
    return Response.json(await gate.promise);
  });
  const loading = store.hydrateInitialPreset("loon");
  const home = await store.previewRemote();
  await store.ensureSubscriptionNodes();
  const first = await store.savePreviewEdit(home.text.replace("log-level: info", "log-level: debug"), {
    initialPreview: home, closeModal: false,
  });
  assert.deepEqual(first.errors, []);
  assert.equal(store.cfg.value.logLevel, "debug");
  gate.resolve(createPreset("loon", "simple"));
  assert.ok(await loading);
  const second = await store.savePreviewEdit(first.text.replace("log-level: debug", "log-level: warning"), {
    initialPreview: first, closeModal: false,
  });
  assert.deepEqual(second.errors, []);
  assert.equal(store.cfg.value.logLevel, "warning");
  store.saveSource(0, { ...source, url: source.url + "/changed" });
  await assert.rejects(store.savePreviewEdit(first.text, { initialPreview: second }), /配置已更改|Config changed/);
  assert.equal(store.cfg.value.logLevel, "warning");
});

test("preview export ignores an inactive preset but edits reject changed inline nodes and pending typing", async (t) => {
  const store = fixture(t).open();
  store.state.project.clients.clash = { ...createPreset("clash", "simple"), inlineNodes: true };
  store.markClientHydrated("clash");
  store.state.project.subscriptions = [{ ...source, nodesByClient: { clash: [node] } }];
  t.mock.method(globalThis, "fetch", async (path) => {
    if (path.endsWith("/health")) return Response.json({ ok: true, version: 2 });
    if (path.endsWith("/api/source")) return Response.json({ entries: [
      { id: source.id, nodes: [{ ...node, port: 8080 }] },
    ] });
    return Response.json(createPreset("loon", "simple"));
  });
  await store.generatePreview("full");
  const preview = store.state.compileResult;
  assert.ok(await store.hydrateInitialPreset("loon"));
  let blob;
  globalThis.document = { createElement: () => ({ click() {} }) };
  t.after(() => { delete globalThis.document; });
  t.mock.method(URL, "createObjectURL", (file) => { blob = file; return "blob:fixture"; });
  store.downloadConfig();
  assert.equal(await blob.text(), preview.text);
  await store.ensureSubscriptionNodes({ force: true });
  assert.throws(() => store.downloadConfig());
  await assert.rejects(store.savePreviewEdit(preview.text, { initialPreview: preview }), /配置已更改|Config changed/);
  await store.generatePreview("full");
  const initialPreview = store.state.compileResult;
  store.cfg.value.logLevel = "warning";
  store.saveTyping("logLevel");
  await assert.rejects(store.savePreviewEdit(initialPreview.text, { initialPreview }), /配置已更改|Config changed/);
  assert.equal(store.cfg.value.logLevel, "warning");
});

test("a dirty editor never saves into a replacement source or changed manual file", async () => {
  const editor = {
    index: 0, text: ref("my draft"), baseline: ref("original"), viewClient: ref("clash"),
    nodeFile: ref({ text: "updated" }),
    commit() { assert.fail("must not publish a stale draft"); },
  };
  await assert.rejects(saveNodeDraft(editor), /订阅或节点已更改|source or its nodes changed/);
  await assert.rejects(saveNodeDraft({ ...editor, index: undefined, manualOnly: true }), /更改|变更|changed/);
  editor.nodeFile.value.text = "original";
  await assert.rejects(saveNodeDraft({ ...editor, sourceChanged: true }), /订阅或节点已更改|source or its nodes changed/);
  assert.equal(editor.text.value, "my draft");
  assert.equal(editor.baseline.value, "original");
});

test("single-source Clash editing keeps raw names and dialers; only output decorates duplicates", async (t) => {
  const store = fixture(t).open();
  const original = "[One]Proxy A!";
  const relay = { ...node, name: original };
  const leaf = { ...node, name: "Leaf", "dialer-proxy": original };
  store.state.project.clients.clash = {
    ...createPreset("clash", "simple"), inlineNodes: true,
    remoteProviders: {
      one: { nodeNameMode: "all", overrideSuffix: "!" },
      two: { nodeNameMode: "duplicates", overrideSuffix: "?" },
    },
  };
  store.state.project.subscriptions = [
    { ...source, nodesByClient: { clash: [relay, leaf] } },
    { ...source, id: "two", name: "Two", nodesByClient: { clash: [{ ...relay, server: "other.example" }] } },
  ];
  for (const index of [0, 1]) {
    const nodeFile = computed(() => store.nodeFileContent("clash", { index, editing: true }));
    const baseline = ref(nodeFile.value.text);
    const text = ref(baseline.value);
    for (const port of [1111, 2222]) {
      const doc = YAML.parse(text.value);
      assert.equal(doc.proxies[0].name, original);
      if (index === 0) assert.equal(doc.proxies[1]["dialer-proxy"], original);
      doc.proxies[0].port = port;
      text.value = YAML.stringify(doc);
      assert.ok(await saveNodeDraft({
        index, text, baseline, nodeFile, viewClient: ref("clash"),
        commit: store.saveNodesFromEditor,
      }));
      assert.equal(store.state.project.subscriptions[index].nodesByClient.clash[0].name, original);
      const output = YAML.parse(store.nodeFileContent("clash", { index }).text).proxies;
      assert.equal(output[0].name, index === 0 ? "[One]" + original + "!" : "[Two]" + original + "?");
      assert.equal(output[0].port, port);
      if (index === 0) assert.equal(output[1]["dialer-proxy"], output[0].name);
    }
  }
  const preview = await store.generatePreview("full");
  assert.deepEqual(preview.errors, []);
  assert.deepEqual(YAML.parse(preview.text).proxies.map((entry) => entry.name), [
    "[One]" + original + "!", "[One]Leaf!", "[Two]" + original + "?",
  ]);
});

for (const operation of ["syncWorkspace", "publishConfig", "refreshSources"]) {
  test(operation + " cannot write a stale tab over an edit saved during the request", async (t) => {
    const { open, data } = fixture(t);
    const token = "t".repeat(32);
    data.set(registryKey, JSON.stringify({ [JSON.stringify(["workspace", ""])]: { managementToken: token } }));
    const older = open();
    older.state.project.clients.clash = createPreset("clash", "simple");
    older.save({ immediatePersist: true });
    if (operation === "refreshSources") older.saveSource(-1, source);
    const newer = open();
    t.mock.method(globalThis, "fetch", async (path) => {
      if (path.endsWith("/health")) return Response.json({ ok: true, version: 2 });
      newer.cfg.value.logLevel = "debug";
      newer.save({ immediatePersist: true });
      if (operation === "syncWorkspace") return Response.json({ clients: ["loon"], drafts: [
        { client: "loon", config: createPreset("loon", "simple"), sources: [] },
      ] });
      if (operation === "refreshSources") return Response.json({ entries: [
        { id: older.state.project.subscriptions[0].id, nodes: [node] },
      ] });
      return Response.json({ managementToken: token, url: "https://backend.example/s/test" });
    });
    if (operation === "syncWorkspace") await older.syncWorkspace({ auto: true });
    else await older[operation]();
    older.flushPersist();
    assert.equal(open().cfg.value.logLevel, "debug");
    if (operation === "syncWorkspace") assert.ok(older.state.project.clients.loon.rules.length);
    if (operation === "refreshSources") assert.equal(older.cfg.value.nodes.length, 1);
    if (operation === "publishConfig") assert.equal(open().pullUrl.value, "https://backend.example/s/test");
  });
}

test("a single tab persists a synced preset but a receipt does not flush ongoing typing", async (t) => {
  const { open, data } = fixture(t);
  const token = "t".repeat(32);
  data.set(registryKey, JSON.stringify({ [JSON.stringify(["workspace", ""])]: { managementToken: token } }));
  const store = open();
  store.state.project.clients.clash = createPreset("clash", "simple");
  store.save({ immediatePersist: true });
  t.mock.method(globalThis, "fetch", async (path) => {
    if (path.endsWith("/workspace")) return Response.json({ clients: ["loon"], drafts: [
      { client: "loon", config: createPreset("loon", "simple"), sources: [] },
    ] });
    store.cfg.value.logLevel = "debug";
    store.saveTyping("logLevel");
    return Response.json({ managementToken: token, url: "https://backend.example/s/test" });
  });
  await store.syncWorkspace({ auto: true });
  assert.ok(open().state.project.clients.loon.rules.length);
  await store.publishConfig();
  assert.equal(open().cfg.value.logLevel, "info");
  assert.equal(store.hasUnsavedDraft(), true);
  store.flushPersist();
  assert.equal(open().cfg.value.logLevel, "debug");
});

test("an unrelated Loon edit and initial load do not cancel a pending Clash template", async (t) => {
  const store = fixture(t).open();
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async (path) => Response.json(
    path.includes("routing") ? await gate.promise : createPreset(path.includes("loon") ? "loon" : "clash", "simple"),
  ));
  const pending = store.chooseTemplate("routing");
  await store.hydrateInitialPreset();
  store.switchClient("loon");
  await store.hydrateInitialPreset();
  store.cfg.value.general.wifiHttpPort = 9001;
  store.saveTyping("wifiHttpPort");
  gate.resolve(createPreset("clash", "routing"));
  await pending;
  assert.equal(store.state.project.clients.clash.templateId, "routing");
  assert.equal(store.cfg.value.general.wifiHttpPort, 9001);
  assert.equal(store.state.toast.visible, false);
});

for (const change of ["sync", "restore"]) {
  test(change + " replacing Clash cancels a pending Clash template", async (t) => {
    const { open, data } = fixture(t);
    data.set(registryKey, JSON.stringify({ [JSON.stringify(["workspace", ""])]: { managementToken: "t".repeat(32) } }));
    const store = open();
    const replacement = newProject();
    replacement.clients.clash.logLevel = "debug";
    const gate = Promise.withResolvers();
    t.mock.method(globalThis, "fetch", async (path) => Response.json(path.endsWith("/workspace")
      ? { clients: ["clash"], drafts: [{ client: "clash", config: replacement.clients.clash, sources: [] }] }
      : await gate.promise));
    const pending = store.chooseTemplate("routing");
    if (change === "sync") await store.syncWorkspace({ auto: true });
    else store.importParsedBackup(replacement);
    assert.equal(store.cfg.value.logLevel, "debug");
    gate.resolve(createPreset("clash", "routing"));
    await pending;
    assert.equal(store.cfg.value.logLevel, "debug");
  });
}
