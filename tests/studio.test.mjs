import test from "node:test";
import assert from "node:assert/strict";
import { createStudioStore, setPath } from "../src/stores/index.js";
import { encryptedBackup, decryptBackup } from "../src/utils/backup.js";
import { createEditHistory } from "../src/utils/history.js";
import { isRemoteFragment } from "../src/utils/remote.js";
import {
  splitFieldLabel,
  plainLabel,
  ruleDisplayName,
  withAddRow,
} from "../src/utils/format-label.js";
import { availableNavItems, sectionName } from "../src/utils/nav.js";
import { EDITOR_THEMES, tokenizeCode } from "../src/utils/editor-highlight.js";
import {
  CLIENTS,
  newProject,
  newRule,
  selectedTemplate,
  validateProject,
} from "../src/shared/model.js";
import { createPreset } from "../src/server/presets.mjs";

test("studio store instances keep project and UI state independent", () => {
  const first = createStudioStore();
  const second = createStudioStore();
  try {
    first.state.project.name = "First workspace";
    first.state.expandedEntries.add("entry");
    first.state.appView = "config";
    assert.notEqual(second.state.project.name, first.state.project.name);
    assert.equal(second.state.expandedEntries.size, 0);
    assert.equal(second.state.appView, "convert");
    assert.equal(
      first.state.repoId,
      first.state.project.client === "singbox" ? "sing" : "meta",
    );
  } finally {
    first.dispose();
    second.dispose();
  }
});

test("rule picker uses configured files and saves their selected order on confirmation", (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  const store = createStudioStore();
  try {
    const files = ["alpha", "beta", "gamma"].map((name) => ({
      name,
      url: `https://example.test/${name}.mrs`,
      ext: "mrs",
    }));
    const rule = { ...newRule(), type: "ruleset", sources: files.slice(0, 2) };
    const other = { ...newRule(), type: "ruleset", sources: files.slice(2) };
    store.cfg.value.rules = [rule, other];
    store.state.repoFiles = [
      { name: "cached", url: "https://example.test/cached.mrs", ext: "mrs" },
    ];
    store.openRulePicker(rule.id);
    assert.equal(fetch.mock.callCount(), 0);
    assert.deepEqual([...store.state.selectionFiles.keys()], files.map((file) => file.url));
    store.state.selectedFiles.add(files[2].url);
    store.reorderZone("rule-picker", 2, 0);
    assert.deepEqual(rule.sources.map((file) => file.name), ["alpha", "beta"]);
    store.confirmRuleSources();
    assert.deepEqual(rule.sources.map((file) => file.name), ["gamma", "alpha", "beta"]);
    store.reorderZone(`rule-sources:${rule.id}`, 0, 2);
    assert.deepEqual(rule.sources.map((file) => file.name), ["alpha", "beta", "gamma"]);
  } finally {
    store.dispose();
  }
});

test("encrypted backups round-trip project data and reject an incorrect password", async () => {
  const project = { name: "Backup fixture", nodes: [{ password: "fixture-secret" }] };
  const password = "fixture-passphrase";
  const encrypted = await encryptedBackup(project, password);
  assert.ok(!encrypted.includes("fixture-secret"));
  assert.deepEqual(await decryptBackup(JSON.parse(encrypted), password), project);
  await assert.rejects(
    decryptBackup(JSON.parse(encrypted), "wrong-passphrase"),
    /解密失败/,
  );
});

test("template installation updates the requested client when client changes while loading", async () => {
  const store = createStudioStore();
  const original = store.state.project.clients.mihomo;
  original.nodes = [{ name: "Retained node" }];
  let resolveResponse;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => new Promise((resolve) => (resolveResponse = resolve));
  try {
    const pending = store.installTemplate("fakeip");
    store.state.project.client = "loon";
    resolveResponse(
      new Response(
        JSON.stringify({ config: { templateId: "fakeip", templateName: "FakeIP" } }),
        { status: 200 },
      ),
    );
    await pending;
    assert.equal(store.state.project.clients.mihomo.templateId, "fakeip");
    assert.deepEqual(store.state.project.clients.mihomo.nodes, original.nodes);
    assert.equal(store.state.project.clients.loon.templateId, null);
  } finally {
    globalThis.fetch = originalFetch;
    store.dispose();
  }
});

test("restoring the selected template preserves project sources and nodes, and invalidates edited previews", async (t) => {
  const store = createStudioStore();
  Object.assign(store.cfg.value, {
    templateId: "realip",
    backendDefault: false,
    rules: [],
    nodes: [{ name: "Retained node" }],
  });
  store.state.project.subscriptions = [{ url: "https://example.test/sub" }];
  store.state.project.clients.loon.rules = [{ name: "Unrelated rule" }];
  Object.assign(store.state, {
    committedPreview: { text: "old output" },
    previewEdited: true,
    previewDraft: "old output",
  });
  t.mock.method(globalThis, "fetch", async (path) => {
    assert.equal(path, "/api/default-template?client=mihomo&mode=realip");
    return Response.json({ config: createPreset("mihomo", "realip") });
  });
  try {
    await store.resetTemplate(selectedTemplate(store.state.project).id);
    assert.ok(store.cfg.value.rules.length > 0);
    assert.deepEqual(store.cfg.value.nodes, [{ name: "Retained node" }]);
    assert.equal(store.cfg.value.backendDefault, false);
    assert.deepEqual(store.state.project.subscriptions, [
      { url: "https://example.test/sub" },
    ]);
    assert.deepEqual(store.state.project.clients.loon.rules, [
      { name: "Unrelated rule" },
    ]);
    assert.equal(store.state.committedPreview, undefined);
    assert.equal(store.state.previewDraft, "");
    assert.equal(store.state.previewEdited, false);
  } finally {
    store.dispose();
  }
});

test("edit history supports grouped typing, undo, redo, and clearing future on new edits", () => {
  const history = createEditHistory();
  const project = { client: "mihomo", rules: [{ id: "rule", values: "initial" }] };
  const input = "typing-group";
  history.record({ project });
  assert.equal(history.canUndo(), false);
  assert.equal(history.canRedo(), false);

  project.rules[0].values = "new";
  history.record({ project }, input);
  project.rules[0].values = "new value";
  history.record({ project }, input);
  history.endGroup();
  project.rules.pop();
  history.record({ project });

  assert.equal(history.canUndo(), true);
  assert.equal(history.undo().project.rules[0].values, "new value");
  assert.equal(history.canRedo(), true);
  assert.equal(history.undo().project.rules[0].values, "initial");
  assert.equal(history.undo(), undefined);

  // Redo forward
  assert.equal(history.redo().project.rules[0].values, "new value");
  assert.equal(history.redo().project.rules.length, 0);
  assert.equal(history.redo(), undefined);

  // Undo once then make a new edit: future must clear
  assert.equal(history.undo().project.rules[0].values, "new value");
  assert.equal(history.canRedo(), true);
  history.record({ project: { client: "mihomo", rules: [{ id: "rule", values: "branch" }] } });
  assert.equal(history.canRedo(), false);
  assert.equal(history.redo(), undefined);
});

test("switching clients alone does not create a project undo step", () => {
  const history = createEditHistory(1);
  history.record({ project: { client: "mihomo", subscriptions: [] } });
  history.record({ project: { client: "singbox", subscriptions: [] } });
  assert.equal(history.undo(), undefined);
  history.record({
    project: { client: "singbox", subscriptions: [{ name: "Test" }] },
  });
  assert.deepEqual(history.undo().project, {
    client: "singbox",
    subscriptions: [],
  });
});

test("store undo/redo updates reactive canUndo/canRedo and debounces typing persistence", (t) => {
  let writes = 0;
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: () => null,
      setItem: () => {
        writes++;
      },
    },
  });
  t.after(() => {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  });

  const store = createStudioStore();
  try {
    // Rapid typing should not write synchronously on every keystroke
    store.state.project.name = "A";
    store.saveTyping("project-name");
    store.state.project.name = "AB";
    store.saveTyping("project-name");
    store.state.project.name = "ABC";
    store.saveTyping("project-name");
    assert.equal(writes, 0, "typing must debounce localStorage writes");

    store.flushPersist();
    assert.equal(writes, 1, "flushPersist writes once");
    assert.equal(store.state.canUndo, true);
    assert.equal(store.state.canRedo, false);

    assert.equal(store.undo(), true);
    assert.equal(store.state.project.name, "我的日常配置");
    assert.equal(store.state.canRedo, true);

    assert.equal(store.redo(), true);
    assert.equal(store.state.project.name, "ABC");
    assert.equal(store.state.canRedo, false);
  } finally {
    store.dispose();
  }
});

test("remote classification preserves native local rewrites and blank named remote drafts", () => {
  const project = newProject();
  project.clients.quantumultx.nativeExtensionEntries.mitm = [
    { id: "draft", name: "", values: "", remote: true },
  ];
  const [draft] =
    validateProject(project).clients.quantumultx.nativeExtensionEntries.mitm;
  assert.equal(draft.name, "");
  assert.equal(isRemoteFragment(draft, "mitm"), true);
  assert.equal(
    isRemoteFragment(
      { values: "[rewrite_remote]\nhttps://example.test/list" },
      "mitm",
    ),
    true,
  );
  assert.equal(
    isRemoteFragment(
      { values: "[rewrite_local]\nexample url https://example.test/next" },
      "mitm",
    ),
    false,
  );
  assert.equal(
    isRemoteFragment(
      { values: "[server_remote]\nhttps://example.test/list" },
      "groups",
    ),
    true,
  );
});

test("unnamed rules display real fields without assigning a name", () => {
  const rule = { ...newRule(), values: "example.test\nsecond.example" };
  assert.equal(ruleDisplayName(rule, "mihomo"), "example.test");
  assert.equal(rule.name, "");
  assert.equal(
    ruleDisplayName({ ...rule, name: "Manual title" }, "mihomo"),
    "Manual title",
  );
  assert.equal(
    ruleDisplayName(
      { ...rule, type: "ruleset", sources: [{ tag: "geosite-test" }] },
      "mihomo",
    ),
    "geosite-test",
  );
});

test("field labels parse middle dots before English keys and general nav tab comes first for every client", () => {
  assert.deepEqual(splitFieldLabel("日志级别 · log-level"), {
    main: "日志级别",
    key: "log-level",
    tail: "",
  });
  assert.deepEqual(splitFieldLabel("匹配出站前缀 · selector（每行一个）"), {
    main: "匹配出站前缀",
    key: "selector",
    tail: "（每行一个）",
  });
  assert.deepEqual(splitFieldLabel("TCP Fast Open · tcp_fast_open"), {
    main: "TCP Fast Open",
    key: "tcp_fast_open",
    tail: "",
  });
  assert.equal(splitFieldLabel("域名匹配 · 每行一个"), null);
  assert.equal(splitFieldLabel("DoH · HTTPS"), null);
  assert.equal(plainLabel("启用 IPv6 · ipv6"), "启用 IPv6 ipv6");

  const project = newProject();
  for (const client of Object.keys(CLIENTS)) {
    project.client = client;
    const configNav = availableNavItems(project).filter(([id]) => id !== "preview");
    assert.equal(
      configNav[0][0],
      "general",
      `${client} should place general tab first`,
    );
    assert.equal(
      configNav.some(([id]) => ["templates", "settings"].includes(id)),
      false,
    );
  }
});

test("structured validationIssues routes accurately without regex guessing and jumpToValidationSection switches view", () => {
  const store = createStudioStore();
  try {
    store.state.appView = "config";
    store.state.page = "rules";
    store.state.compileResult = {
      client: store.state.project.client,
      errors: ["任意自定义错误文案"],
      errorDetails: [{ message: "任意自定义错误文案", section: "panel" }],
    };
    assert.deepEqual(store.validationIssues.value, [
      { message: "任意自定义错误文案", section: "panel" },
    ]);

    store.jumpToValidationSection("convert");
    assert.equal(store.state.appView, "convert");

    store.jumpToValidationSection("panel");
    assert.equal(store.state.appView, "config");
    assert.equal(store.state.page, "panel");
  } finally {
    store.dispose();
  }
});

test("saving a custom template stays on the current config page, peeking config preserves backendDefault, and setPath blocks prototype pollution", () => {
  const store = createStudioStore();
  try {
    store.state.appView = "config";
    store.state.page = "dns";
    store.saveCustomTemplate("我的分流模板");
    assert.equal(store.state.appView, "config");
    assert.equal(store.state.page, "dns");
    assert.equal(store.state.project.customTemplates.length, 1);

    // Peeking at config view does not overwrite backendDefault
    store.state.project.clients.mihomo.templateId = null;
    store.state.project.clients.mihomo.backendDefault = true;
    store.navigate("config");
    assert.equal(store.state.appView, "config");
    assert.equal(store.state.project.clients.mihomo.backendDefault, true);
    assert.equal(store.state.project.clients.mihomo.templateId, null);

    // Prototype pollution guard on intermediate and leaf keys
    const target = {};
    setPath(target, "__proto__.polluted", true);
    setPath(target, "a.constructor.prototype.polluted", true);
    setPath(target, "constructor", "bad");
    assert.equal(({}).polluted, undefined);
    assert.equal(Object.hasOwn(target, "constructor"), false);
  } finally {
    store.dispose();
  }
});

test("handleHistoryKeydown supports Ctrl+Z, Ctrl+Shift+Z, and Ctrl+Y, and group-members zone reorders members", () => {
  const store = createStudioStore();
  try {
    store.state.project.name = "Step 1";
    store.save();
    store.state.project.name = "Step 2";
    store.save();

    const makeKey = (opts) => {
      let prevented = false;
      return {
        defaultPrevented: false,
        isComposing: false,
        repeat: false,
        altKey: false,
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        target: null,
        preventDefault() {
          prevented = true;
        },
        get prevented() {
          return prevented;
        },
        ...opts,
      };
    };

    const undoEv = makeKey({ key: "z", code: "KeyZ" });
    store.handleHistoryKeydown(undoEv);
    assert.equal(undoEv.prevented, true);
    assert.equal(store.state.project.name, "Step 1");

    const redoShiftZ = makeKey({ key: "Z", code: "KeyZ", shiftKey: true });
    store.handleHistoryKeydown(redoShiftZ);
    assert.equal(redoShiftZ.prevented, true);
    assert.equal(store.state.project.name, "Step 2");

    store.handleHistoryKeydown(makeKey({ key: "z", code: "KeyZ" }));
    assert.equal(store.state.project.name, "Step 1");

    const redoY = makeKey({ key: "y", code: "KeyY" });
    store.handleHistoryKeydown(redoY);
    assert.equal(redoY.prevented, true);
    assert.equal(store.state.project.name, "Step 2");

    // Policy group member drag reordering
    const group = store.cfg.value.groups[0];
    group.members = ["A", "B", "C"];
    store.reorderZone(`group-members:${group.id ?? 0}`, 0, 2, { commit: true });
    assert.deepEqual(group.members, ["B", "C", "A"]);
  } finally {
    store.dispose();
  }
});

test("preview modal editing validates before saving, undo/redo shortcuts surface toast actions, and add-row positions track drags", async (t) => {
  const store = createStudioStore();
  try {
    store.state.appView = "config";
    store.state.page = "preview";
    store.state.compileResult = {
      text: "old: 1\n",
      mode: "template",
      client: "mihomo",
      errors: [],
    };
    store.state.previewDraft = "old: 1\n";
    store.openModal("preview-edit", "Mihomo.yaml · 编辑配置");

    // Invalid draft stays in modal without mutating previewDraft
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
      calls++;
      if (calls === 1) {
        return Response.json({ text: "", errors: ["YAML 语法错误"], warnings: [] });
      }
      return Response.json({ text: "saved: true\n", errors: [], warnings: [] });
    });

    const bad = await store.savePreviewEdit("bad: [");
    assert.equal(bad.errors.length, 1);
    assert.equal(store.state.modal.open, true);
    assert.equal(store.state.previewDraft, "old: 1\n");
    assert.equal(store.state.previewEdited, false);

    // Valid draft commits, closes modal, and checkpoints history
    const ok = await store.savePreviewEdit("saved: true\n");
    assert.deepEqual(ok.errors, []);
    assert.equal(store.state.modal.open, false);
    assert.equal(store.state.previewDraft, "saved: true\n");
    assert.equal(store.state.previewEdited, true);

    // The history toast offers Undo and keyboard shortcuts still support Redo.
    store.state.project.name = "First";
    store.save();
    store.state.project.name = "Second";
    store.save();
    assert.equal(store.undo(), true);
    assert.equal(store.state.project.name, "First");
    assert.equal(store.state.toast.visible, true);
    assert.deepEqual(store.state.toast.actions.map((a) => a.label), ["撤销"]);
    assert.equal(store.redo(), true);
    assert.equal(store.state.project.name, "Second");
    assert.deepEqual(store.state.toast.actions.map((a) => a.label), ["撤销"]);
    store.state.toast.actions[0].onClick();
    assert.equal(store.state.project.name, "First");

    // Draggable add-row position per client & zone
    assert.equal(store.addPosition("rules", 3, 0), 0);
    store.setAddPosition("rules", 2);
    assert.equal(store.addPosition("rules", 3, 0), 2);
    assert.equal(store.addPosition("rules", 1, 0), 1);
    const merged = withAddRow(["a", "b", "c"], 2, (x) => x);
    assert.deepEqual(
      merged.map((e) => (e.isAdd ? "__ADD__" : e.item)),
      ["a", "b", "__ADD__", "c"],
    );
  } finally {
    store.dispose();
  }
});

test("navigation location persists across reloads via sessionStorage and falls back safely for incompatible pages", (t) => {
  const mem = new Map();
  const prevSession = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    },
  });
  t.after(() => {
    if (prevSession) Object.defineProperty(globalThis, "sessionStorage", prevSession);
    else delete globalThis.sessionStorage;
  });

  const first = createStudioStore();
  try {
    first.switchClient("singbox");
    first.navigate("config", "rules");
    first.setTab("rules", "online");
  } finally {
    first.dispose();
  }

  // Simulated reload creates a brand-new store instance
  const reloaded = createStudioStore();
  try {
    assert.equal(reloaded.state.appView, "config");
    assert.equal(reloaded.state.page, "rules");
    assert.equal(reloaded.state.project.client, "singbox");
    assert.equal(reloaded.state.repoId, "sing");
    assert.equal(reloaded.currentTab("rules", "arrange"), "online");
  } finally {
    reloaded.dispose();
  }

  // Incompatible saved page (mitm on mihomo) falls back cleanly to general
  mem.set(
    "subscription-studio-nav-v1",
    JSON.stringify({ appView: "config", page: "mitm", client: "mihomo", tabs: {} }),
  );
  const fallback = createStudioStore();
  try {
    assert.equal(fallback.state.appView, "config");
    assert.equal(fallback.state.page, "general");
    assert.equal(fallback.state.project.client, "mihomo");
  } finally {
    fallback.dispose();
  }
});

test("inbounds precedes groups without TUN prefix, Ctrl+S save keeps modal open, and syntax highlighter is lossless", async (t) => {
  for (const client of ["mihomo", "singbox", "xray"]) {
    const project = newProject();
    project.client = client;
    const nav = availableNavItems(project);
    const inbIdx = nav.findIndex(([id]) => id === "inbounds");
    const grpIdx = nav.findIndex(([id]) => id === "groups");
    assert.ok(inbIdx > 0 && inbIdx < grpIdx, `${client}: inbounds should precede groups`);
    assert.equal(nav[inbIdx][2], "入站");
    assert.equal(sectionName("inbounds", client), "入站");
  }

  // In-place modal save (Ctrl+S) keeps modal open
  const store = createStudioStore();
  try {
    store.state.compileResult = { text: "a: 1\n", mode: "template", client: "mihomo", errors: [] };
    store.state.previewDraft = "a: 1\n";
    store.openModal("preview-edit", "编辑配置");
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ text: "a: 2\n", errors: [], warnings: [] }),
    );
    const res = await store.savePreviewEdit("a: 2\n", { closeModal: false });
    assert.deepEqual(res.errors, []);
    assert.equal(store.state.modal.open, true);
    assert.equal(store.state.previewDraft, "a: 2\n");
  } finally {
    store.dispose();
  }

  // Editor themes & lossless tokenization across YAML, JSONC, and CONF
  assert.ok(EDITOR_THEMES.length >= 5);
  for (const [format, sample] of [
    ["json", '{\n  // disabled entry\n  "tag": "PROXY",\n  "port": 7890,\n  "enabled": true\n}'],
    ["yaml", "# comment\nport: 7890\nrules:\n  - DOMAIN-SUFFIX,example.com,DIRECT"],
    ["conf", "[Rule]\n# disabled\nDOMAIN-SUFFIX,example.com,PROXY\nFINAL,DIRECT"],
  ]) {
    const lines = tokenizeCode(sample, format);
    const rebuilt = lines.map((tokens) => tokens.map((tok) => tok.text).join("")).join("\n");
    assert.equal(rebuilt, sample, `lossless ${format} tokenization`);
  }
});

test("savePrefs preserves compileResult without undo steps, full preview stays on preview page, and in-place node save preserves _subIds", async (t) => {
  const store = createStudioStore();
  try {
    store.state.appView = "config";
    store.state.page = "preview";
    store.state.compileResult = {
      text: "mode: rule\n",
      mode: "full",
      client: "mihomo",
      errors: [],
      warnings: [],
    };
    const prevUndo = store.state.canUndo;
    store.prefs.value.editorTheme = "nord";
    store.savePrefs();
    assert.equal(store.state.compileResult?.text, "mode: rule\n");
    assert.equal(store.state.canUndo, prevUndo);

    // Full preview returning an error stays on preview instead of forcing navigation back to convert
    t.mock.method(globalThis, "fetch", async (url) => {
      if (url === "/api/compile") {
        return Response.json({
          text: "",
          errors: ["规则策略不存在"],
          errorDetails: [{ message: "规则策略不存在", section: "convert" }],
          warnings: [],
        });
      }
      if (url === "/api/parse-nodes") {
        return Response.json({
          nodes: [{ name: "Manual-1", type: "ss", server: "1.1.1.1", port: 443 }],
          warnings: [],
        });
      }
      return Response.json({});
    });
    await store.generatePreview("full", false);
    assert.equal(store.state.appView, "config");
    assert.equal(store.state.page, "preview");

    // In-place node editor save keeps modal open and tags manual nodes with _subIds
    store.openModal("nodes", "导入节点");
    await store.saveNodesFromEditor("proxies: []", undefined, { closeModal: false });
    assert.equal(store.state.modal.open, true);
    assert.equal(store.cfg.value.nodes.length, 1);
    assert.deepEqual(store.cfg.value.nodes[0]._subIds, ["__manual__"]);
  } finally {
    store.dispose();
  }
});




