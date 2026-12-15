import test from "node:test";
import assert from "node:assert/strict";
import YAML from "yaml";
import { createPreset } from "../src/server/presets.mjs";
import { compilePublished } from "../src/server/subscriptions.mjs";
import { compile, compileSection, formatNodeFile, mergeNodes } from "../src/shared/compiler.js";
import { newProject, stripSecrets, validateProject } from "../src/shared/model.js";
import { syncSectionToConfig } from "../src/shared/section-sync.js";
import { createSubGraftStore } from "../src/stores/index.js";

const sources = [
  { id: "a", name: "北岸", url: "https://nodes.example/a" },
  { id: "b", name: "南岸", url: "https://nodes.example/b" },
];
const node = (name, host) => ({ name, type: "http", server: host + ".example", port: 80 });
const names = (text) => YAML.parse(text).proxies.map(({ name }) => name);
const providers = (text) => YAML.parse(text)["proxy-providers"];

function workspace(t, remoteProviders) {
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.clients.clash = { ...createPreset("clash", "simple"), remoteProviders };
  store.state.project.subscriptions = structuredClone(sources);
  return store;
}

test("Clash remote naming is opt-in and identical in the config, node file and static publication", async () => {
  const config = createPreset("clash", "simple");
  assert.equal(providers(formatNodeFile("clash", config, sources).text).北岸.override, undefined);
  config.remoteProviders = {
    a: { nodeNameMode: "all", overrideSuffix: " ·专线", overrideUdp: "true" },
    b: { nodeNameMode: "duplicates", overridePrefix: "B-", overrideSuffix: "!", overrideTfo: "false" },
  };
  const preview = compile(config, "clash", { mode: "full", remoteSubscriptions: sources });
  assert.deepEqual(preview.errors, []);
  const expected = providers(preview.text);
  assert.deepEqual(expected.北岸.override, { "additional-prefix": "[北岸]", "additional-suffix": " ·专线", udp: true });
  assert.deepEqual(expected.南岸.override, { tfo: false });
  assert.deepEqual(providers(formatNodeFile("clash", config, sources).text), expected);
  const published = await compilePublished(
    { client: "clash", config, sources }, {},
    ({ config, sources }) => compile(config, "clash", { mode: "full", remoteSubscriptions: sources }),
    () => assert.fail("remote mode must not fetch subscriptions"),
  );
  assert.deepEqual(providers(published.text), expected);
});

for (const section of ["groups", "preview"]) {
  test("Clash " + section + " YAML keeps a literal [北岸] fixed but follows renames for untouched automatic prefixes", async (t) => {
    const store = workspace(t, { a: { overrideUdp: "true" }, b: { nodeNameMode: "all", overridePrefix: "   " } });
    const full = section === "preview";
    const original = full ? await store.generatePreview("full", false) : await store.generateSectionPreview(section);
    const edited = YAML.parse(original.text);
    edited["proxy-providers"].北岸.override["additional-prefix"] = "[北岸]";
    edited["proxy-providers"].南岸["health-check"].interval = 600;
    const text = YAML.stringify(edited, { lineWidth: 0 });
    if (!full) store.state.sectionDraft = text;
    const synced = full ? await store.savePreviewEdit(text) : await store.applySectionEdit();
    assert.deepEqual(synced.errors, []);
    assert.equal(store.cfg.value.remoteProviders.a.overridePrefix, "[北岸]");
    assert.equal(store.cfg.value.remoteProviders.b.overridePrefix, undefined);
    store.state.project.subscriptions[0].name = "西岸";
    store.state.project.subscriptions[1].name = "东岸";
    const renamed = providers((await store.generatePreview("full", false)).text);
    assert.deepEqual(renamed.西岸.override, { "additional-prefix": "[北岸]", udp: true });
    assert.equal(renamed.东岸.override["additional-prefix"], "[东岸]");
    assert.equal(renamed.东岸["health-check"].interval, 600);
  });
}

test("Clash explicitly rewriting a generated scalar as an equal literal fixes it even in an otherwise unchanged preview", () => {
  const config = createPreset("clash", "simple");
  config.remoteProviders = { a: { nodeNameMode: "all" } };
  const { text } = compile(config, "clash", { mode: "full", remoteSubscriptions: sources });
  const edited = text.replace('"[北岸]"', "'[北岸]'");
  assert.notEqual(edited, text);
  const result = syncSectionToConfig("clash", "preview", edited, config, sources, { mode: "full", baselineText: text });
  assert.deepEqual(result.errors, []);
  assert.equal(result.config.remoteProviders.a.overridePrefix, "[北岸]");
});

test("Clash YAML import preserves a suffix without inventing a prefix and supports switching naming off", () => {
  const config = createPreset("clash", "simple");
  const section = compileSection(config, "clash", "groups", { remoteSubscriptions: sources });
  const parsed = YAML.parse(section.text);
  const a = parsed["proxy-providers"].北岸;
  a.override = { "additional-suffix": " / VIP", udp: true };
  const text = YAML.stringify(parsed);
  const imported = syncSectionToConfig("clash", "groups", text, config, sources);
  assert.deepEqual(imported.errors, []);
  assert.equal(imported.config.remoteProviders.a.nodeNameMode, "all");
  assert.deepEqual(providers(formatNodeFile("clash", imported.config, sources).text).北岸.override, a.override);
  delete a.override["additional-suffix"];
  const cleared = syncSectionToConfig("clash", "groups", YAML.stringify(parsed), imported.config, sources, { baselineText: text });
  assert.deepEqual(cleared.errors, []);
  assert.deepEqual(cleared.config.remoteProviders.a, { overrideUdp: "true" });
  assert.deepEqual(providers(formatNodeFile("clash", cleared.config, sources).text).北岸.override, { udp: true });
});

test("Clash saved projects preserve legacy suffix-only output and clearing a fixed prefix restores automatic naming", (t) => {
  const project = newProject();
  project.clients.clash.remoteProviders = { a: { overrideSuffix: "!" }, b: { overridePrefix: "B " } };
  const restored = validateProject(stripSecrets(project)).clients.clash;
  const store = workspace(t, restored.remoteProviders);
  const output = () => providers(store.nodeFileContent("clash").text);
  assert.deepEqual(output().北岸.override, { "additional-suffix": "!" });
  assert.deepEqual(output().南岸.override, { "additional-prefix": "B " });
  store.setRemoteProviderOption("b", "overridePrefix", "");
  assert.deepEqual(output().南岸.override, { "additional-prefix": "[南岸]" });
  store.setRemoteProviderOption("a", "nodeNameMode", "off");
  assert.equal(output().北岸.override, undefined);
  assert.equal(store.cfg.value.remoteProviders.a, undefined);
});

test("Clash turning naming off clears both legacy fields without reviving a prefix from raw YAML", async (t) => {
  const store = workspace(t, {
    a: { overridePrefix: "[北岸]", overrideSuffix: "!", overrideUdp: "true" },
    b: { nodeNameMode: "duplicates", overridePrefix: "B-" },
  });
  const original = await store.generatePreview("full", false);
  const edited = YAML.parse(original.text);
  edited["proxy-providers"].北岸["health-check"].lazy = true;
  const saved = await store.savePreviewEdit(YAML.stringify(edited));
  assert.deepEqual(saved.errors, []);
  assert.equal(store.cfg.value.remoteProviders.b.nodeNameMode, "duplicates");
  assert.equal(store.cfg.value.remoteProviders.b.overridePrefix, "B-");
  store.state.project.subscriptions[0].name = "西岸";
  const bySource = (providers) => Object.values(providers).find(({ url }) => url === sources[0].url);
  const renamed = YAML.parse((await store.generatePreview("full", false)).text);
  const provider = bySource(renamed["proxy-providers"]);
  assert.equal(provider.override["additional-prefix"], "[北岸]");
  provider["health-check"].interval = 450;
  assert.deepEqual((await store.savePreviewEdit(YAML.stringify(renamed))).errors, []);
  store.setRemoteProviderOption("a", "nodeNameMode", "off");
  assert.deepEqual(store.cfg.value.remoteProviders.a, { overrideUdp: "true", healthCheckInterval: 450 });
  const next = providers((await store.generatePreview("full", false)).text);
  assert.deepEqual(bySource(next).override, { udp: true });
  assert.deepEqual(providers(store.nodeFileContent("clash").text).西岸.override, { udp: true });
  assert.equal(next.南岸.override, undefined);
});

test("Clash Off detaches only the selected legacy raw provider, including after a rename", async (t) => {
  for (const section of ["groups", "preview"]) {
    const store = workspace(t, {
      a: { overridePrefix: "[北岸]", overrideSuffix: "!", overrideUdp: "true" },
      b: { overridePrefix: "B-" },
    });
    const original = section === "groups" ? await store.generateSectionPreview(section) : await store.generatePreview("full", false);
    const raw = YAML.parse(original.text);
    const bound = raw["proxy-providers"].北岸;
    bound["health-check"].lazy = true;
    raw["proxy-providers"].custom = { url: "https://nodes.example/custom", override: { "additional-suffix": "!" } };
    store.cfg.value.sectionOverrides[section] = YAML.stringify(raw) + "# preserve this note\n";
    if (section === "groups") store.state.project.subscriptions[0].name = "西岸";
    store.setRemoteProviderOption("a", "nodeNameMode", "off");
    const saved = store.cfg.value.sectionOverrides[section];
    assert.match(saved, /# preserve this note/);
    const next = providers((await store.generatePreview("full", false)).text);
    assert.deepEqual(next.北岸.override, { udp: true });
    assert.equal(next.北岸["health-check"].lazy, true);
    assert.deepEqual(next.南岸, raw["proxy-providers"].南岸);
    assert.deepEqual(next.custom, raw["proxy-providers"].custom);
  }
});

test("Clash inline naming uses original names, not already decorated names, in preview, export and refresh", async (t) => {
  const remoteProviders = {
    a: { nodeNameMode: "all", overridePrefix: "A ", overrideSuffix: "!" },
    b: { nodeNameMode: "duplicates", overrideSuffix: " ·专线" },
  };
  const store = workspace(t, remoteProviders);
  const input = {
    a: [node("香港 01", "hk-a"), node("新加坡", "sg")],
    b: [node("香港 01", "hk-b"), node("首尔", "kr")],
  };
  const manual = node("Manual", "manual");
  const config = { ...createPreset("clash", "simple"), inlineNodes: true, nodes: [manual], remoteProviders };
  store.cfg.value.inlineNodes = true;
  store.cfg.value.nodes = [manual];
  for (const sub of store.state.project.subscriptions) sub.nodesByClient = { clash: input[sub.id] };
  const expected = ["Manual", "A 香港 01!", "A 新加坡!", "[南岸]香港 01 ·专线", "首尔"];
  const preview = await store.generatePreview("full", false);
  assert.deepEqual(preview.errors, []);
  assert.deepEqual(names(preview.text), expected);
  assert.deepEqual(names(store.nodeFileContent("clash").text), expected);
  assert.deepEqual(names(store.nodeFileContent("clash", { index: 1 }).text), expected.slice(-2));
  assert.equal(input.a[0].name, "香港 01");
  const refresh = () => compilePublished(
    { client: "clash", config, sources }, { concurrency: 2 },
    ({ config }) => compile(config, "clash", { mode: "full" }),
    async ({ id }) => ({ text: YAML.stringify({ proxies: input[id] }) }),
  );
  assert.deepEqual(names((await refresh()).text), expected);
  input.a.shift();
  assert.deepEqual(names((await refresh()).text), ["Manual", "A 新加坡!", "香港 01", "首尔"]);
});

test("Clash duplicate naming counts distinct nodes after deduplication and keeps both memberships", () => {
  const entries = sources.map((source) => ({ ...source, nodes: [node("HK", "shared")] }));
  const remoteProviders = { a: { nodeNameMode: "duplicates" }, b: { nodeNameMode: "duplicates" } };
  const merged = mergeNodes("clash", entries, [], { remoteProviders });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, "HK");
  assert.deepEqual(merged[0]._subIds, ["a", "b"]);
});
