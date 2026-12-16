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
});
