import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import YAML from "yaml";
import { createServer } from "../src/server/server.mjs";
import { createPreset } from "../src/server/presets.mjs";
import { validateEditor, validatePublishedArtifact } from "../src/shared/compiler.js";
import { createSubGraftStore } from "../src/stores/index.js";

test("Clash affixes and source-local dialers agree in the preview and a pulled publication", async (t) => {
  const a = { id: "north", name: "North", url: "https://nodes.example/north" };
  const b = { id: "south", name: "South", url: "https://nodes.example/south" };
  const nodes = new Map([a, b].map(({ url, id }) => [url, [
    { name: "Relay", type: "socks5", server: id + ".example", port: 1080 },
    { name: "Leaf", type: "http", server: id + "-leaf.example", port: 8080, "dialer-proxy": "Relay" },
  ]]));
  const server = createServer({ sqlitePath: ":memory:", request: async (url) => {
    assert.ok(nodes.has(url), "only the in-memory subscriptions may be requested");
    return { status: 200, text: YAML.stringify({ proxies: nodes.get(url) }), headers: {} };
  } });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await server[Symbol.asyncDispose]();
  });
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.backend = "http://127.0.0.1:" + server.address().port;
  store.state.project.clients.clash = {
    ...createPreset("clash", "simple"), inlineNodes: true, remoteProviders: {
      north: { nodeNameMode: "all", overrideSuffix: " / VIP" },
      south: { nodeNameMode: "duplicates", overrideSuffix: "!" },
    },
  };
  store.state.project.subscriptions = [b, a].map((source) => ({
    ...source, nodesByClient: { clash: structuredClone(nodes.get(source.url)) },
  }));

  const check = (text) => {
    const byServer = Object.fromEntries(YAML.parse(text).proxies.map((node) => [node.server, node]));
    assert.equal(byServer["north.example"].name, "[North]Relay / VIP");
    assert.equal(byServer["north-leaf.example"].name, "[North]Leaf / VIP");
    assert.equal(byServer["north-leaf.example"]["dialer-proxy"], byServer["north.example"].name);
    assert.equal(byServer["south.example"].name, "[South]Relay!");
    assert.equal(byServer["south-leaf.example"].name, "[South]Leaf!");
    assert.equal(byServer["south-leaf.example"]["dialer-proxy"], byServer["south.example"].name);
  };
  const preview = await store.generatePreview("full", false);
  assert.deepEqual(preview.errors, []);
  check(preview.text);
  check(store.nodeFileContent("clash").text);
  const response = await fetch(await store.publishConfig());
  assert.equal(response.status, 200);
  check(await response.text());
});

test("Clash DNS validation keeps the editor section boundary without relaxing full validation", () => {
  const dns = {
    "proxy-server-nameserver-policy": { "rule-set:corp": "https://resolver.example/dns-query" },
  };
  const errors = (scope, doc, section) => validateEditor({
    client: "clash", scope, section, text: YAML.stringify(doc), locale: "en",
  }).errors.join("\n");
  assert.match(errors("section-preview", { dns }, "dns"), /require at least one enabled/);
  assert.match(errors("preview", { dns }), /require at least one enabled/);
  dns["proxy-server-nameserver"] = ["1.1.1.1"];
  assert.equal(errors("section-preview", { dns }, "dns"), "");
  assert.match(errors("preview", { dns }), /Missing rule provider.*corp/);
  assert.throws(() => validatePublishedArtifact("clash", YAML.stringify({ dns }), { locale: "en" }), /Missing rule provider.*corp/);
  const doc = { dns, "rule-providers": { corp: { type: "inline", behavior: "domain", payload: ["corp.example"] } } };
  assert.equal(errors("preview", doc), "");
  validatePublishedArtifact("clash", YAML.stringify(doc), { locale: "en" });
  doc["rule-providers"].corp.behavior = "ipcidr";
  assert.match(errors("preview", doc), /ipcidr.*corp/);
  dns["proxy-server-nameserver"].push(null, "9.9.9.9");
  assert.match(errors("section-preview", { dns }, "dns"), /Entry 2.*proxy-server-nameserver/);
});

const policyKey = "proxy-server-nameserver-policy";
const ai = "Category-AI-!CN";
function clashDnsStore(t, domains) {
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.clients.clash = createPreset("clash", "simple");
  store.cfg.value.dns.proxyPolicies = domains.map((domains, i) => ({ id: String(i), domains, servers: "1.1.1.1" }));
  return store;
}

test("Clash DNS edits keep hidden sources and multiline cards through re-enabling and reordering", async (t) => {
  const domains = ["RULE-SET:" + ai, "a.example\nb.example", "c.example"];
  const store = clashDnsStore(t, domains);
  store.toggleRuleSource(ai, false);
  const section = YAML.parse((await store.generateSectionPreview("dns")).text);
  const url = "https://doh.example/dns-query?routes=one,two";
  section.dns[policyKey]["c.example"] = url;
  store.state.sectionDraft = YAML.stringify(section);
  assert.equal((await store.applySectionEdit()).exactMatch, true);
  store.toggleRuleSource(ai, true);
  assert.deepEqual(store.cfg.value.dns.proxyPolicies.map((p) => p.domains), domains);
  const doc = YAML.parse((await store.generatePreview("template", false)).text);
  const policies = doc.dns[policyKey];
  assert.deepEqual(policies["c.example"], [url]);
  doc.dns[policyKey] = { "c.example": policies["c.example"], ...policies };
  assert.deepEqual((await store.savePreviewEdit(YAML.stringify(doc))).errors, []);
  const rebuilt = await store.generateSectionPreview("dns");
  assert.deepEqual(Object.keys(rebuilt.config.dns[policyKey]), ["c.example", "RULE-SET:" + ai, "a.example", "b.example"]);
  store.updateRuleSource(ai, { tag: "NewAI" });
  assert.equal(store.cfg.value.dns.proxyPolicies[1].domains, "RULE-SET:NewAI");
  store.deleteRuleSource("NewAI");
  assert.equal(store.cfg.value.dns.proxyPolicies.length, 2);
});

test("Clash DNS section rejects missing providers and keeps the hidden part of an edited or deleted match", async (t) => {
  for (const remove of [false, true]) {
    const store = clashDnsStore(t, ["rule-set:" + ai + ",GeoSite-CN"]);
    store.toggleRuleSource(ai, false);
    const { text } = await store.generateSectionPreview("dns");
    const section = YAML.parse(text);
    store.state.sectionDraft = YAML.stringify({ dns: { ...section.dns, [policyKey]: { "rule-set:Missing": "1.1.1.1" } } });
    assert.match((await store.applySectionEdit()).errors.join(" "), /Missing/);
    if (remove) delete section.dns[policyKey]["rule-set:GeoSite-CN"];
    else section.dns[policyKey]["rule-set:GeoSite-CN"] = "9.9.9.9";
    store.state.sectionDraft = YAML.stringify(section);
    assert.equal((await store.applySectionEdit()).exactMatch, true);
    store.toggleRuleSource(ai, true);
    const rebuilt = await store.generateSectionPreview("dns");
    assert.deepEqual(rebuilt.config.dns[policyKey], {
      ["rule-set:" + ai]: ["1.1.1.1"],
      ...(!remove && { "rule-set:GeoSite-CN": ["9.9.9.9"] }),
    });
  }
});

test("validation jumps reveal the offending Mihomo DNS policy, listener or port tab", async (t) => {
  const store = clashDnsStore(t, ["a.example", "a.example"]);
  store.setTab("clash-inbounds", "tun");
  store.cfg.value.listeners = [{ type: "http", name: "invalid", port: 99999 }];
  store.cfg.value.inbound.redirPort = 70000;
  const { errorDetails } = await store.generatePreview("template", false);
  const policy = errorDetails.find(issue => issue.field === "proxyPolicies");
  store.jumpToValidationSection(policy.section, policy);
  assert.equal(store.currentTab("clash-dns"), "policies");
  assert.ok(store.isExpanded(store.entryKey("dns.proxyPolicies", "1")));
  const listener = errorDetails.find(issue => issue.field === "listeners");
  store.jumpToValidationSection(listener.section, listener);
  assert.equal(store.currentTab("clash-inbounds"), "listeners");
  const port = errorDetails.find(issue => issue.field === "redirPort");
  store.jumpToValidationSection(port.section, port);
  assert.equal(store.currentTab("clash-inbounds"), "base");
});
