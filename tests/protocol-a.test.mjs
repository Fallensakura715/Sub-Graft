import test from "node:test";
import assert from "node:assert/strict";
import YAML from "yaml";
import { createServer } from "../src/server/server.mjs";
import { createPreset } from "../src/server/presets.mjs";
import { parseUpstream, parseUpstreamAll } from "../src/server/subscriptions.mjs";
import {
  compile, extractConfigSection, mergeNodes, parseNodes, validateEditor, validatePublishedArtifact,
} from "../src/shared/compiler.js";
import { syncSectionToConfig } from "../src/shared/section-sync.js";
import { blockedCacheFields } from "../src/shared/model/singbox-capabilities.js";
import { createSubGraftStore } from "../src/stores/index.js";
import { editorCompletion } from "../src/utils/editor-completion.js";
import { clashToXray } from "../src/shared/xray.js";

const socks = (tag, extra) => ({ tag, type: "socks", server: "node.example", server_port: 443, ...extra });
function preset() {
  const c = createPreset("singbox", "simple");
  c.nodes = [socks("sample")];
  return c;
}
const full = (c) => compile(c, "singbox", { mode: "full" });
const publish = (config) => validatePublishedArtifact("singbox", JSON.stringify(config));
function choices(text, options) {
  const result = editorCompletion(text, text.length, {
    format: "json", scope: "preview", client: "singbox", ...options,
  });
  return result.fields.map((key) => result.insert(key));
}

test("A01: local parse-nodes API preserves SOCKS transport and flags non-equivalent SNI", async (t) => {
  const app = createServer({ sqlitePath: ":memory:" });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => app.close(resolve)));
  const node = {
    protocol: "socks", tag: "Demo",
    settings: { address: "node.example", port: 443, user: "test", pass: "example" },
    streamSettings: { security: "tls", tlsSettings: { serverName: "cert.example" } },
  };
  for (const options of [{}, { allClients: true }, { allClients: true, inputFormat: "xray" }]) {
    const res = await fetch("http://127.0.0.1:" + app.address().port + "/api/parse-nodes", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client: "clash", text: JSON.stringify({ outbounds: [node] }), ...options }),
    });
    assert.equal(res.status, 200);
    const { nodes: [out], warnings } = await res.json();
    assert.equal(out.tls, true);
    assert.equal(out.servername, "cert.example");
    assert.equal(out.username, "test");
    assert.match(warnings.join(), /SNI/);
  }
  node.streamSettings.security = "reality";
  await assert.rejects(parseUpstream(JSON.stringify(node), "clash"), /SOCKS/);
});

test("A02: DNS toggles, suggestions, reverse sync and post-override validation agree", () => {
  for (const key of ["disable_cache", "disable_expire"]) {
    const c = preset();
    c.dns.optimistic = true;
    assert.deepEqual(blockedCacheFields(c.dns), ["cache", "disableExpire"]);
    const dns = { [key]: true, optimistic: { enabled: true, timeout: "3h" } };
    assert.throws(() => publish({ dns }), /optimistic/);
    assert.deepEqual(choices('{"dns":{"' + key + '":true,"optimistic":'), ["false"]);
    assert.deepEqual(choices('{"dns":{"optimistic":true,"' + key + '":'), ["false"]);
    const text = JSON.stringify({ dns });
    assert.match(validateEditor({ client: "singbox", scope: "preview", text }).errors[0], /optimistic/);
    assert.match(syncSectionToConfig("singbox", "dns", text, c).errors[0], /optimistic/);
    c.nativeExtensionEntries.dns = [{ id: "native", values: JSON.stringify({ dns: { [key]: true } }) }];
    assert.equal(full(c).errorDetails[0].section, "dns");
    c.nativeExtensionEntries.dns = [];
    c.sectionOverrides = { dns: text };
    assert.equal(full(c).errorDetails[0].section, "dns");
    c.sectionOverrides = {};
    if (key === "disable_cache") c.dns.cache = false;
    else c.dns.disableExpire = true;
    assert.equal(full(c).errorDetails[0].section, "dns");
    c.dns.optimistic = false;
    assert.deepEqual(blockedCacheFields(c.dns), ["optimistic"]);
    assert.deepEqual(full(c).errors, []);
    publish({ dns: { ...dns, optimistic: { enabled: false } } });
  }
  const c = preset();
  const output = full(c);
  output.config.dns.optimistic = { enabled: true, timeout: "3h" };
  const section = extractConfigSection(output, "singbox", "dns");
  const synced = syncSectionToConfig("singbox", "dns", section.text, c);
  assert.deepEqual(synced.errors, []);
  assert.equal(synced.exactMatch, true);
  assert.deepEqual(full(synced.config).config.dns.optimistic, output.config.dns.optimistic);
});

test("A03: required TLS on creation, completion and final config including extra JSON", (t) => {
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.client = "singbox";
  for (const type of ["anytls", "tuic", "hysteria2", "shadowtls"]) {
    assert.equal(store.addGroup(0, type).tlsEnabled, true);
    const c = preset();
    const out = { id: "g", name: "demo", type, server: "node.example", serverPort: 443, password: "test" };
    c.groups.push(out);
    assert.equal(full(c).errorDetails[0].section, "groups");
    assert.throws(() => publish({ outbounds: [{ type, tls: { enabled: false } }] }), /tls.enabled/);
    assert.deepEqual(choices('{"outbounds":[{"type":"' + type + '","tls":{"enabled":'), ["true"]);
    assert.deepEqual(choices('{"tls":{"enabled":', { scope: "outbound", outboundType: type }), ["true"]);
    out.tlsEnabled = false;
    out.values = '{"tls":{"enabled":true,"server_name":"cert.example","min_version":"1.3"}}';
    const valid = full(c);
    assert.deepEqual(valid.errors, []);
    publish(valid.config);
    const section = extractConfigSection(valid, "singbox", "groups");
    const synced = syncSectionToConfig("singbox", "groups", section.text, c);
    assert.deepEqual(synced.errors, []);
    const form = synced.config.groups.find((g) => g.name === out.name);
    assert.equal(form.tlsEnabled, true);
    assert.equal(form.tlsServerName, "cert.example");
    assert.equal(JSON.parse(form.values).tls.min_version, "1.3");
    out.tlsEnabled = true;
    out.values = '{"tls":{"enabled":false}}';
    assert.match(full(c).errors[0], /tls.enabled/);
    c.nativeExtensionEntries.groups = [{ id: "native", values: JSON.stringify({ outbounds: [{ type }] }) }];
    out.values = "";
    assert.match(full(c).errors[0], /tls.enabled/);
  }
  const c = preset();
  const hy = { id: "hy", name: "demo", type: "hysteria2", tlsEnabled: true, obfsType: "salamander" };
  c.groups.push(hy);
  assert.match(full(c).errors[0], /obfs.password/);
  hy.values = '{"obfs":{"password":"test"}}';
  assert.deepEqual(full(c).errors, []);
  publish(full(c).config);
  validatePublishedArtifact("singbox-lx", '{"outbounds":[{"type":"tuic"}]}');
});

test("A04–05: source-local transitive references survive renaming, reverse order, dedup and reservations", () => {
  for (const client of ["singbox", "clash", "xray"]) {
    const make = (name, server, parent) => client === "singbox" ? socks(name, { server, detour: parent })
      : client === "clash" ? { name, type: "socks5", server, port: 443, "dialer-proxy": parent }
      : { tag: name, protocol: "socks", settings: { address: server, port: 443 },
          streamSettings: { sockopt: { dialerProxy: parent, mark: 3 } } };
    const source = (id, address = id) => ({ id, name: id, nodes: [
      make("leaf", "leaf.example", "middle"), make("middle", "middle.example", "Route"),
      make("Route", address + ".example"),
    ] });
    const entries = [source("a"), source("b"), source("c", "a")];
    const before = structuredClone(entries);
    for (const input of [entries, [...entries].reverse()]) {
      const merged = mergeNodes(client, input, ["Route", "Route a"]);
      assert.equal(merged.length, 6);
      const lookup = new Map(merged.map((o) => [o.name || o.tag, o]));
      const follow = (o) => lookup.get(o.detour || o["dialer-proxy"] || o.streamSettings.sockopt.dialerProxy);
      for (const leaf of merged.filter((o) => (o.name || o.tag).startsWith("leaf "))) {
        const target = follow(follow(leaf));
        assert.deepEqual(target._subIds, leaf._subIds);
        assert.equal(target.server || target.settings.address, leaf._subIds.includes("b") ? "b.example" : "a.example");
        if (client === "xray") assert.equal(leaf.streamSettings.sockopt.mark, 3);
      }
      const config = client === "clash" ? { proxies: merged } : { outbounds: merged };
      validatePublishedArtifact(client, JSON.stringify(config));
      merged.pop();
      assert.throws(() => validatePublishedArtifact(client, JSON.stringify(config)), /dialer|detour/);
    }
    assert.deepEqual(entries, before);
    assert.throws(() => mergeNodes(client, [{ id: "x", nodes: [make("x", "x.example", "x")] }]), /循环|Circular/);
  }
  validatePublishedArtifact("clash", JSON.stringify({
    proxies: [{ name: "local", "dialer-proxy": "DIRECT" }, { name: "other", "dialer-proxy": "group" }],
    "proxy-groups": [{ name: "group" }],
  }));
});

test("A06: detour survives both import entry points; targets without a verified representation warn", async () => {
  const text = JSON.stringify({ outbounds: [socks("Route"), socks("leaf", { detour: "Route" })] });
  for (const client of ["clash", "xray"]) {
    for (const result of [await parseUpstream(text, client),
      await parseUpstreamAll(text, client), await parseUpstreamAll(text, client, undefined, { inputFormat: "singbox" })]) {
      const leaf = result.nodes.find((o) => (o.name || o.tag) === "leaf");
      assert.equal(leaf["dialer-proxy"] || leaf.streamSettings.sockopt.dialerProxy, "Route");
      assert.deepEqual(result.warnings, []);
    }
  }
  const all = (await parseUpstreamAll(text, "singbox")).conversions;
  assert.match(all.loon.warnings.join(), /拨号/);
  for (const [type, nodes] of [["clash", all.clash.nodes], ["xray", all.xray.nodes]]) {
    const input = type === "clash" ? YAML.stringify({ proxies: nodes }) : JSON.stringify({ outbounds: nodes });
    const back = await parseUpstream(input, "singbox");
    assert.equal(back.nodes.find((o) => o.tag === "leaf").detour, "Route");
  }
});

test("A07: explicit SOCKS4 and SOCKS4a never become UDP SOCKS5", async () => {
  const legacy = [socks("v4", { version: "4" }), socks("v4a", { version: "4a" })];
  const text = JSON.stringify({ outbounds: [...legacy, socks("v5", { version: "5" }), socks("default")] });
  for (const result of [await parseUpstream(text, "clash"), await parseUpstreamAll(text, "clash"),
    await parseUpstreamAll(text, "clash", undefined, { inputFormat: "singbox" })]) {
    assert.deepEqual(result.nodes.map((o) => o.name), ["v5", "default"]);
    assert.match(result.warnings.join(), /SOCKS4a/);
  }
  assert.deepEqual((await parseUpstream(text, "singbox")).nodes.slice(0, 2), legacy);
  await assert.rejects(parseUpstream(JSON.stringify(legacy), "xray"), /SOCKS4a/);
});

test("A08: peer-only WireGuard in single, YAML and explicit imports maps all peers or fails", async () => {
  const wg = { name: "WG", type: "wireguard", ip: "192.0.2.1/32", "private-key": "test", peers: [
    { server: "one.example", port: 111, "public-key": "one", "allowed-ips": ["192.0.2.0/24"] },
    { server: "2001:db8::2", port: 222, "public-key": "two", "pre-shared-key": "example", "allowed-ips": ["2001:db8::/32"] },
  ] };
  const yaml = YAML.stringify({ proxies: [wg] });
  assert.deepEqual(parseNodes(JSON.stringify(wg), "clash"), [wg]);
  for (const result of [await parseUpstream(yaml, "xray"), await parseUpstreamAll(yaml, "xray"),
    await parseUpstreamAll(yaml, "xray", undefined, { inputFormat: "clash" })]) {
    assert.deepEqual(result.nodes[0].settings.peers, [
      { endpoint: "one.example:111", publicKey: "one", allowedIPs: ["192.0.2.0/24"] },
      { endpoint: "[2001:db8::2]:222", publicKey: "two", preSharedKey: "example", allowedIPs: ["2001:db8::/32"] },
    ]);
  }
  wg.peers[1].reserved = [1, 2, 3];
  assert.throws(() => clashToXray([wg]), /reserved/);
  await assert.rejects(parseUpstream(YAML.stringify({ proxies: [wg] }), "xray"), /reserved/);
});

test("A04–06: duplicate source labels cannot copy one node's dialer to another", async () => {
  const input = [
    socks("r"), socks("s"),
    socks("dup", { server: "a.example", detour: "r" }),
    socks("dup", { server: "b.example", detour: "s" }),
    socks("dup", { server: "c.example" }),
  ];
  for (const entries of [input, [...input].reverse()]) {
    const text = JSON.stringify({ outbounds: entries });
    const all = await parseUpstreamAll(text, "clash");
    for (const client of ["clash", "xray"]) {
      for (const result of [all.conversions[client], await parseUpstream(text, client)]) {
        assert.deepEqual(result.warnings, []);
        const nodes = mergeNodes(client, [{ id: "a", name: "a", nodes: result.nodes }]);
        for (const original of input.slice(2)) {
          const node = nodes.find((n) => (n.server || n.settings?.address) === original.server);
          assert.ok(node);
          assert.equal(node["dialer-proxy"] || node.streamSettings?.sockopt?.dialerProxy, original.detour);
        }
      }
    }
  }
  input[3].server = input[2].server;
  const ambiguous = await parseUpstream(JSON.stringify(input), "clash");
  assert.match(ambiguous.warnings.join(), /同名/);
  assert.ok(!ambiguous.nodes.some((node) => node.server === "a.example"));
});

test("A04–05: edited previews, effective overrides and publication reject invalid dialer graphs", () => {
  for (const client of ["singbox", "singbox-lx", "xray", "clash"]) {
    const make = (name, dest) => client === "clash"
      ? { name, type: "socks5", server: "node.example", port: 443, "dialer-proxy": dest }
      : client === "xray"
        ? { tag: name, protocol: "socks", streamSettings: { sockopt: { dialerProxy: dest } } }
        : socks(name, { detour: dest });
    const format = (nodes) => JSON.stringify({ [client === "clash" ? "proxies" : "outbounds"]: nodes });
    for (const nodes of [[make("a", "b")], [make("a", "b"), make("b", "a")], [make("a", "a")]]) {
      const text = format(nodes);
      assert.ok(validateEditor({ client, scope: "preview", text }).errors.length);
      assert.throws(() => validatePublishedArtifact(client, text));
    }
    const ambiguous = format([make("a", "missing"), make("a", "b"), make("b")]);
    assert.throws(() => validatePublishedArtifact(client, ambiguous), /同名|ambiguous/);
    const length = client === "singbox" ? 4000 : 32;
    const chain = Array.from({ length }, (_, i) => make(String(i), i < length - 1 ? String(i + 1) : undefined));
    validatePublishedArtifact(client, format(chain));
  }
  const labels = mergeNodes("singbox", [{ id: "a", name: "sub", nodes: [
    socks("dup"), socks("dup", { server: "b.example" }), socks("dup", { server: "c.example" }), socks("dup sub 2"),
  ] }], ["dup sub 3"]);
  assert.deepEqual(labels.map((n) => n.tag), ["dup sub", "dup sub 4", "dup sub 5", "dup sub 2"]);
  const c = preset();
  c.sectionOverrides = { groups: JSON.stringify({ outbounds: [socks("a", { detour: "a" })] }) };
  assert.equal(full(c).errorDetails[0].section, "groups");
});

test("A07–08: original JSONC and base64-only native endpoints stay importable", async () => {
  const legacy = socks("legacy", { version: "4a" });
  const text = "// exported configuration\n" + JSON.stringify({ outbounds: [legacy, socks("modern")] });
  const clash = await parseUpstream(text, "clash");
  assert.deepEqual(clash.nodes.map((n) => n.name), ["modern"]);
  assert.match(clash.warnings.join(), /SOCKS4a/);
  const wg = { type: "wireguard", tag: "wg", address: ["192.0.2.1/32"], private_key: "test",
    peers: [{ address: "one.example", port: 443, public_key: "test" }] };
  const raw = JSON.stringify({ endpoints: [wg] });
  const result = await parseUpstreamAll(Buffer.from(raw).toString("base64"), "singbox", undefined, { inputFormat: "base64" });
  assert.deepEqual(result.nodes, [{ ...wg, _singboxEndpoint: true }]);
  assert.equal(result.convertible, false);
  await assert.rejects(parseUpstreamAll(Buffer.from("no nodes").toString("base64"), "singbox", undefined, { inputFormat: "base64" }), /Base64/);
});

test("A08: bare YAML peer-only WireGuard takes the same path as a proxies list", async () => {
  const wg = { name: "wg", type: "wireguard", ip: "192.0.2.1/32", "private-key": "test", peers: [
    { server: "one.example", port: 111, "public-key": "one", "allowed-ips": ["192.0.2.0/24"] },
    { server: "two.example", port: 222, "public-key": "two", "allowed-ips": ["198.51.100.0/24"] },
  ] };
  const input = YAML.stringify(wg);
  const all = await parseUpstreamAll(input, "clash");
  for (const client of ["xray", "singbox"]) {
    const expected = await parseUpstream(YAML.stringify({ proxies: [wg] }), client);
    assert.deepEqual(await parseUpstream(input, client), expected);
    assert.deepEqual(all.conversions[client], expected);
  }
});

test("A03: sing-box-lx round trips omitted TLS unchanged", () => {
  const c = createPreset("singbox-lx", "simple");
  c.nodes = [socks("sample")];
  c.groups.push({ id: "hy", name: "hy", type: "hysteria2", server: "hy.example", serverPort: 443, password: "test" });
  const render = (config) => compile(config, "singbox-lx", { mode: "full" });
  const section = extractConfigSection(render(c), "singbox-lx", "groups");
  const synced = syncSectionToConfig("singbox-lx", "groups", section.text, c);
  assert.deepEqual(synced.errors, []);
  assert.equal(synced.exactMatch, true);
  assert.equal(render(synced.config).config.outbounds.find((node) => node.tag === "hy").tls, undefined);
});

test("A08: an omitted or empty peer list uses the top-level WireGuard endpoint, never a malformed list", async (t) => {
  const app = createServer({ sqlitePath: ":memory:" });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => app.close(resolve)));
  const wg = { type: "wireguard", name: "wg", ip: "192.0.2.1/32", "private-key": "test",
    server: "peer.example", port: 443, "public-key": "one", reserved: [1, 2, 3] };
  for (const node of [wg, { ...wg, peers: [] }, { ...wg, peers: null }]) {
    const text = YAML.stringify({ proxies: [node] });
    for (const options of [{}, { allClients: true }, { allClients: true, inputFormat: "clash" }]) {
      const response = await fetch("http://127.0.0.1:" + app.address().port + "/api/parse-nodes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client: "xray", text, ...options }),
      });
      assert.equal(response.status, 200);
      const data = await response.json();
      const result = options.allClients ? data.conversions.xray : data;
      assert.equal(result.error, undefined);
      assert.deepEqual(result.nodes[0].settings.peers, [{ endpoint: "peer.example:443", publicKey: "one" }]);
      assert.deepEqual(result.nodes[0].settings.reserved, [1, 2, 3]);
    }
  }
  const peer = { server: "other.example", port: 8080, "public-key": "two" };
  assert.deepEqual(clashToXray([{ ...wg, peers: [peer] }])[0].settings.peers,
    [{ endpoint: "other.example:8080", publicKey: "two" }]);
  for (const peers of ["", {}, [{ server: "other.example" }], [peer, null]]) {
    assert.throws(() => clashToXray([{ ...wg, peers }]), /wireguard-peer/);
  }
});

test("manual QX conversion keeps credentials intact and skips unsupported quoting", async (t) => {
  const app = createServer({ sqlitePath: ":memory:" });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app[Symbol.asyncDispose]());
  const quoted = 'shadowsocks=198.51.100.2:443,method=aes-128-gcm,password="a,tag=foo",udp-relay=true,tag=Quoted';
  const simple = 'shadowsocks=198.51.100.3:443,method=aes-128-gcm,password=plain,udp-relay=true,tag=Simple';
  const quotesOnly = quoted.replace("a,tag=foo", "abc").replace("tag=Quoted", "tag=QuotesOnly");
  async function conversions(lines, inputFormat = "quantumultx") {
    const raw = "[server_local]\n" + lines.join("\n");
    const response = await fetch("http://127.0.0.1:" + app.address().port + "/api/parse-nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept-Language": "en-US" },
      body: JSON.stringify({
        client: "clash", inputFormat, allClients: true,
        text: inputFormat === "base64" ? Buffer.from(raw).toString("base64") : raw,
      }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).conversions;
  }
  const mixed = await conversions([quoted, simple]);
  assert.deepEqual(mixed.quantumultx.nodes, [
    { name: "Quoted", _native: quoted },
    { name: "Simple", _native: simple },
  ]);
  assert.deepEqual(await conversions([quoted, simple], "base64"), mixed);
  for (const [id, output] of Object.entries(mixed)) {
    if (id === "quantumultx") continue;
    assert.deepEqual(output.nodes.map((node) => node.name ?? node.tag), ["Simple"], id);
    assert.match(output.warnings.join(" "), /quoted passwords/i, id);
  }
  const nativeOnly = await conversions([quoted]);
  assert.deepEqual(nativeOnly.quantumultx.nodes, [{ name: "Quoted", _native: quoted }]);
  assert.match(nativeOnly.clash.error, /quoted passwords/i);
  assert.equal(nativeOnly.clash.nodes, undefined);
  assert.deepEqual((await conversions([quotesOnly])).quantumultx.nodes, [{ name: "QuotesOnly", _native: quotesOnly }]);
  const nativeClash = [
    { name: "Quoted", type: "ss", server: "198.51.100.2", port: 443, cipher: "aes-128-gcm", password: "a,tag=foo" },
    { name: "Simple", type: "ss", server: "198.51.100.3", port: 443, cipher: "aes-128-gcm", password: "plain" },
  ];
  const outgoing = (await parseUpstreamAll(YAML.stringify({ proxies: nativeClash }), "clash", undefined,
    { inputFormat: "clash" })).conversions;
  assert.deepEqual(outgoing.clash.nodes, nativeClash);
  assert.deepEqual(outgoing.quantumultx.nodes.map((node) => node.name), ["Simple"]);
  assert.match(outgoing.quantumultx.warnings.join(" "), /逗号/);
});

test("A06: Clash DIRECT follows the sing-box preset through import, node export and published refresh", async (t) => {
  const leaf = { name: "leaf", server: "node.example", port: 80, type: "http", "dialer-proxy": "DIRECT" };
  const text = YAML.stringify({ proxies: [leaf] });
  const app = createServer({ sqlitePath: ":memory:", request: async () => ({ status: 200, text, headers: {} }) });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => app.close(resolve)));
  const origin = "http://127.0.0.1:" + app.address().port;
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.backend = origin;
  for (const client of ["singbox", "singbox-lx"]) {
    for (const mode of ["simple", "routing"]) {
      store.state.project.client = client;
      store.state.project.clients[client] = createPreset(client, mode);
      await store.importManualNodes(text, "clash");
      const preview = await store.generatePreview("full", false);
      assert.deepEqual(preview.errors, []);
      const direct = preview.config.outbounds.find((o) => o.type === "direct").tag;
      const verify = (config) => {
        const node = config.outbounds.find((o) => o.tag === "leaf");
        assert.equal(node.detour, direct);
        assert.equal(Object.keys(node).some((key) => key.startsWith("_")), false);
      };
      verify(preview.config);
      verify(JSON.parse(store.nodeFileContent(client).text));
      const manual = JSON.parse(store.nodeFileContent(client, { manualOnly: true, editing: true }).text);
      verify(manual);
      manual.outbounds[0].server_port = 81;
      await store.saveNodesFromEditor(JSON.stringify(manual), undefined, { mode: "view", client, manualOnly: true });
      assert.equal(store.manualNodes(client)[0]._clashDirect, true);
      assert.equal(store.manualNodes(client)[0].server_port, 81);
      verify(JSON.parse(store.nodeFileContent(client, { manualOnly: true }).text));
      const published = await fetch(origin + "/api/publish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client, config: createPreset(client, mode),
          sources: [{ id: "a", name: "A", url: "https://feed.example/" + client + "/" + mode }] }),
      });
      assert.equal(published.status, 201);
      const pull = await fetch((await published.json()).url);
      assert.equal(pull.status, 200);
      verify(await pull.json());
    }
  }
});

test("A06: DIRECT cannot mask native missing targets, ambiguous exits or a same-source relay", async () => {
  const leaf = { name: "leaf", server: "node.example", port: 80, type: "http", "dialer-proxy": "DIRECT" };
  const asNodes = async (proxies) => (await parseUpstream(YAML.stringify({ proxies }), "singbox")).nodes;
  const c = preset();
  c.nodes = [socks("leaf", { detour: "DIRECT" })];
  assert.match(full(c).errors[0], /detour/);
  c.nodes = await asNodes([{ ...leaf, "dialer-proxy": "missing" }]);
  assert.match(full(c).errors[0], /detour/);
  c.nodes = await asNodes([leaf]);
  c.groups.find((g) => g.type === "direct").name = "Local Exit";
  const renamed = full(c);
  assert.deepEqual(renamed.errors, []);
  assert.equal(renamed.config.outbounds.find((o) => o.tag === "leaf").detour, "Local Exit");
  c.groups.push({ id: "second", name: "Another Exit", type: "direct" });
  assert.match(full(c).errors[0], /detour/);
  c.groups.pop();
  const relay = { name: "DIRECT", type: "http", server: "relay.example", port: 80 };
  c.nodes = mergeNodes("singbox", [{ id: "a", name: "first", nodes: await asNodes([leaf, relay]) }], ["DIRECT"]);
  const result = full(c);
  assert.deepEqual(result.errors, []);
  const outbounds = result.config.outbounds;
  assert.equal(outbounds.find((o) => o.tag === "leaf").detour, outbounds.find((o) => o.server === "relay.example").tag);
});

test("A04: a disabled Xray dialer cycle stays editable but cannot block preview or publication", async (t) => {
  const app = createServer({ sqlitePath: ":memory:" });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app[Symbol.asyncDispose]());
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.backend = "http://127.0.0.1:" + app.address().port;
  store.state.project.client = "xray";
  const c = createPreset("xray", "simple");
  const live = { tag: "live", protocol: "socks", settings: { address: "live.example", port: 1080 } };
  c.nodes = [live, { ...live, tag: "paused", streamSettings: { sockopt: { dialerProxy: "paused" } } }];
  store.state.project.clients.xray = c;
  const toggle = (enabled) => store.toggleEntryEnabled("nodes", store.cfg.value.nodes[1], 1, enabled);
  toggle(false);
  const preview = await store.generatePreview("full", false);
  assert.deepEqual(preview.errors, []);
  assert.match(preview.text, /paused/);
  assert.ok(JSON.parse(store.nodeFileContent("xray").text).outbounds.some((n) => n.tag === "paused"));
  const pull = await fetch(await store.publishConfig());
  assert.equal(pull.status, 200);
  assert.deepEqual((await pull.json()).outbounds.map((o) => o.tag), ["live", "DIRECT", "REJECT"]);
  live.streamSettings = { sockopt: { dialerProxy: "paused" } };
  assert.match((await store.generatePreview("full", false)).errors[0], /dialerProxy/);
  toggle(true);
  assert.match((await store.generatePreview("full", false)).errors[0], /循环|Circular/);
  assert.throws(() => store.nodeFileContent("xray"), /循环|Circular/);
  const draft = store.nodeFileContent("xray", { editing: true });
  assert.match(draft.mergeError, /循环|Circular/);
  store.state.project.subscriptions = [{ id: "other", nodesByClient: { xray: [{ ...live, tag: "other" }] } }];
  const combined = store.nodeFileContent("xray", { editing: true });
  assert.equal(combined.text, "");
  assert.match(combined.mergeError, /循环|Circular/);
  store.state.project.subscriptions = [];
  const nodes = JSON.parse(draft.text);
  delete nodes.outbounds[1].streamSettings;
  await store.saveNodesFromEditor(JSON.stringify(nodes), undefined, { mode: "view", client: "xray" });
  assert.deepEqual((await store.generatePreview("full", false)).errors, []);
  assert.ok(store.nodeFileContent("xray").text);
});
