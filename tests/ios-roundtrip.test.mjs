import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { createServer } from "../src/server/server.mjs";
import { createPreset } from "../src/server/presets.mjs";
import { parseUpstreamAll } from "../src/server/subscriptions.mjs";
import { createSubGraftStore } from "../src/stores/index.js";
import {
  compile, compileSection, parseIni, parseNodes, validateEditor, validatePublishedArtifact,
} from "../src/shared/compiler.js";
import { generalLock } from "../src/shared/compiler/ios-general.js";
import { entryStateKey, newProject, SUBSCRIPTION_MANUAL_ID, validateProject } from "../src/shared/model.js";
import { loonFields, qxFields } from "../src/shared/model/ios-fields.js";
import { syncSectionToConfig } from "../src/shared/section-sync.js";
import { editorCompletion } from "../src/utils/editor-completion.js";

const complete = (client, text) => editorCompletion(text, text.length, { client, format: "conf", scope: "preview" });
const qx = "quantumultx";
const preset = (client) => createPreset(client, "simple");

async function localServer(t) {
  const app = createServer({ sqlitePath: ":memory:", key: Buffer.alloc(32, 7).toString("base64"), policy: { publicMode: true } });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(() => app[Symbol.asyncDispose]());
  return "http://127.0.0.1:" + app.address().port;
}

for (const client of ["loon", "shadowrocket"]) {
  test(`${client}: native export and explicit import preserve spaces, commas and escapes`, async () => {
    const config = preset(client);
    const native = client === "loon"
      ? 'Sample = HTTP, example.invalid, 443, "test, user", "a\\"b c"'
      : "Sample = ss, 192.0.2.1, 443, encrypt-method=aes-128-gcm, password=example";
    config.nodes = [{ name: "Sample", _native: native, _subIds: [SUBSCRIPTION_MANUAL_ID] }];
    const result = compile(config, client, { mode: "full" });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(parseNodes(result.text, client), [{ name: "Sample", _native: native }]);
    const imported = await parseUpstreamAll(result.text, client, async () => ({ parse: () => [] }), { inputFormat: client });
    assert.deepEqual(imported.nodes, [{ name: "Sample", _native: native }]);
    for (const bad of ['name = http, host, 443, "open', "name = ss, , 443", "https://example.invalid/?x=ss,host"]) {
      assert.throws(() => parseNodes(bad, client));
    }
  });

  test(`${client}: General → DNS form → preview keeps unknown keys, not stale DNS`, async (t) => {
    const store = createSubGraftStore();
    t.after(() => store.dispose());
    store.state.project.client = client;
    const config = preset(client);
    config.dns.hosts = "host.example = 192.0.2.5";
    store.state.project.clients[client] = config;
    const section = await store.generateSectionPreview("general");
    store.state.sectionDraft = section.text.replace(/dns-server = .+/, "dns-server = 192.0.2.1") + "custom-option = value\n";
    const saved = await store.applySectionEdit();
    assert.deepEqual(saved.errors, []);
    assert.equal(store.cfg.value.dns.servers, "192.0.2.1");
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "");
    assert.doesNotMatch(store.cfg.value.sectionOverrides.general, /dns-server/);
    store.cfg.value.dns.servers = "192.0.2.2";
    const dns = await store.generateSectionPreview("dns");
    assert.match(dns.text, /dns-server = 192\.0\.2\.2\n/);
    assert.doesNotMatch(dns.text, /dns-server = 192\.0\.2\.1\n/);
    assert.match(dns.text, /host.example = 192\.0\.2\.5/);
    assert.match(dns.text, /custom-option = value/);
    store.state.sectionDraft = dns.text.replace("test-timeout = 3", "test-timeout = 7");
    await store.applySectionEdit();
    assert.equal(store.cfg.value.general.testTimeout, 7);
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "");
    assert.equal(store.cfg.value.sectionOverrides.dns, undefined);
  });

  test(`${client}: shared full edits keep both forms live; whole overrides identify their owner`, () => {
    const config = preset(client);
    const baselineText = compile(config, client).text;
    const edited = baselineText.replace(/dns-server = .+/, "dns-server = 192.0.2.1\nextra-flag = yes");
    const synced = syncSectionToConfig(client, "preview", edited, config, [], { baselineText });
    assert.deepEqual(synced.errors, []);
    synced.config.dns.servers = "192.0.2.2";
    const result = compile(synced.config, client);
    assert.match(result.text, /dns-server = 192\.0\.2\.2/);
    assert.match(result.text, /extra-flag = yes/);
    assert.equal(generalLock(client, { dns: "[Host]\na.example = 192.0.2.1" }), "");
    const partial = syncSectionToConfig(client, "dns", "[General]\ndns-server = 192.0.2.3", synced.config);
    assert.equal(partial.config.dns.servers, "192.0.2.3");
    assert.deepEqual(partial.config.general, synced.config.general);
    assert.match(compile(partial.config, client).text, /extra-flag = yes/);
    const raw = "[General]\ndns-server = 192.0.2.1\ndns-server = 192.0.2.2";
    assert.equal(generalLock(client, { dns: raw }), "dns");
    const ambiguous = syncSectionToConfig(client, "general", raw, config);
    assert.equal(generalLock(client, ambiguous.config.sectionOverrides), "general");
    assert.equal(parseIni(compile(ambiguous.config, client).text).General.length, 2);
  });
}

test("Quantumult X no-system checks only effective, enabled, unscoped DNS across entry points", () => {
  const config = preset(qx);
  Object.assign(config.dns, { noSystem: true, doh: "", doq: "", servers: "" });
  const opts = { mode: "full", remoteSubscriptions: [{ id: "sub", name: "Demo", url: "https://source.invalid/" }] };
  const result = compile(config, qx, opts);
  assert.equal(result.errorDetails[0].section, "dns");
  assert.match(result.errors[0], /no-system/);
  const disabled = "192.0.2.1";
  config.dns.servers = disabled;
  config.entryEnabled[entryStateKey("dns.textServers:dns.servers", disabled, 0)] = false;
  assert.match(compile(config, qx).errors[0], /no-system/);
  config.nativeExtensionEntries.dns.push({ id: "d", values: "[dns]\nserver = 192.0.2.2" });
  assert.deepEqual(compile(config, qx).errors, []);
  const invalid = "[dns]\nno-system\n# server = 192.0.2.1\n;doh-server = https://dns.invalid/\nserver = /example.com/192.0.2.1\ndoq-server = /*.example.com/quic://dns.invalid\ndoh-server = /example.com/https://dns.invalid/";
  config.sectionOverrides.dns = invalid;
  assert.match(compile(config, qx).errors[0], /no-system/);
  assert.match(validateEditor({ client: qx, scope: "preview", text: invalid }).errors[0], /no-system/);
  assert.throws(() => validatePublishedArtifact(qx, invalid), /no-system/);
  const rejected = syncSectionToConfig(qx, "dns", invalid, config);
  assert.match(rejected.errors[0], /no-system/);
  assert.equal(rejected.config, config);
  for (const resolver of ["server = [2001:db8::1]:53", "server = 192.0.2.1", "doh-server = https://dns.invalid/query", "doq-server = quic://dns.invalid:853"]) {
    config.sectionOverrides.dns = invalid + "\n" + resolver;
    assert.deepEqual(compile(config, qx).errors, []);
    assert.doesNotThrow(() => validatePublishedArtifact(qx, config.sectionOverrides.dns));
  }
});

test("Quantumult X built-in filters and omitted force-policy survive form regeneration", () => {
  const rows = [
    "FILTER_LAN, tag=LAN, inserted-resource=true, enabled=true",
    "FILTER_REGION, tag=CN, force-policy=direct, inserted-resource=true, enabled=false",
    "https://rules.invalid/a.list, tag=A, opt-parser=false, enabled=true",
    "https://rules.invalid/b.list, tag=B, force-policy=reject, enabled=true",
  ];
  const text = "[filter_remote]\n" + rows.join("\n") + "\n[filter_local]\nfinal,direct";
  const { config, errors } = syncSectionToConfig(qx, "rules", text, preset(qx));
  assert.deepEqual(errors, []);
  assert.deepEqual(config.rules.map((r) => r.policy), ["", "DIRECT", "", "REJECT"]);
  const result = compile(config, qx);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(parseIni(result.text).filter_remote, rows);
  assert.doesNotThrow(() => validatePublishedArtifact(qx, result.text, { publicMode: true }));
  config.rules[0].policy = "PROXY";
  assert.match(compile(config, qx).text, /FILTER_LAN, tag=LAN, force-policy=proxy,/);
  for (const url of ["FILTER_OTHER", "FILTER_LAN/child", "http://127.0.0.1/private.list", "https://user:pass@example.invalid/a.list"]) {
    config.rules[0].sources[0].url = url;
    assert.ok(compile(config, qx, { policy: { publicMode: true } }).errors.length);
    assert.throws(() => validatePublishedArtifact(qx, "[filter_remote]\n" + url, { publicMode: true }));
  }
  assert.throws(() => validatePublishedArtifact("loon", "[Remote Rule]\nFILTER_LAN"));
});

test("Loon canonical ports, alias import, current enums and legacy warnings use one profile", () => {
  const config = preset("loon");
  config.general.allowWifiAccess = true;
  const section = compileSection(config, "loon", "general");
  for (const key of ["wifi-access-socks5-port", "wifi-access-socket5-port"]) {
    const text = section.text.replace("wifi-access-socks5-port = 7221", key + " = 8898");
    const synced = syncSectionToConfig("loon", "general", text, config);
    assert.equal(synced.config.general.wifiSocksPort, 8898);
    const emitted = compile(synced.config, "loon");
    assert.match(emitted.text, /wifi-access-socks5-port = 8898/);
    assert.doesNotMatch(emitted.text, /socket5-port/);
  }
  const both = syncSectionToConfig("loon", "general", section.text + "wifi-access-socket5-port = 9999\n", config);
  assert.equal(both.config.general.wifiSocksPort, 7221);
  assert.doesNotMatch(compile(both.config, "loon").text, /socket5-port/);
  const keys = complete("loon", "[General]\n").fields;
  for (const [name, field] of Object.entries(loonFields)) {
    assert.ok(keys.includes(field.key));
    if (field.kind !== "choice") continue;
    assert.deepEqual(complete("loon", "[General]\n" + field.key + " = ").fields, field.values);
    config.general[name] = field.values.at(-1);
  }
  assert.deepEqual(compileSection(config, "loon", "general").warnings, []);
  config.general.interfaceMode = "wifi";
  config.general.domainRejectMode = "HTTP";
  const legacy = compileSection(config, "loon", "general");
  assert.equal(legacy.warnings.length, 2);
  assert.match(legacy.text, /domain-reject-mode = HTTP/);
  config.sectionOverrides.general = "[General]\nallow-wifi-access = true\nwifi-access-socks5-port = 65536";
  assert.equal(compile(config, "loon").errorDetails[0].section, "general");
  assert.throws(() => validatePublishedArtifact("loon", config.sectionOverrides.general), /socks5-port/);
});

test("Quantumult X timeout and enum diagnostics, policy and TLS completion are client-specific", () => {
  const config = preset(qx);
  config.general.serverCheckTimeout = 5000;
  assert.deepEqual(compileSection(config, qx, "general").warnings, []);
  config.general.serverCheckTimeout = 9000;
  assert.match(compileSection(config, qx, "general").warnings[0], /5000/);
  for (const value of ["none", "no-error-no-answer"]) {
    config.general.dnsRejectDomainBehavior = value;
    assert.match(compile(config, qx).text, new RegExp("dns_reject_domain_behavior = " + value));
  }
  assert.deepEqual(complete(qx, "[general]\ndns_reject_domain_behavior = ").fields, qxFields.dnsRejectDomainBehavior.values);
  assert.deepEqual(complete(qx, "[policy]\nurl-latency-benchmark=Demo, alive-checking=").fields, ["true", "false"]);
  assert.deepEqual(complete(qx, "[server_local]\nhttp=example.invalid:443, tls-verification=").fields, ["true", "false", "example.com"]);
  assert.deepEqual(complete("loon", "[Proxy]\nDemo = HTTP, example.invalid, 443, tls-verification=").fields, ["true", "false"]);
});

for (const client of ["loon", "shadowrocket"]) {
  test(client + ": adjacent native sections survive General and DNS saves without locking the forms", async (t) => {
    const store = createSubGraftStore();
    t.after(() => store.dispose());
    store.state.project.client = client;
    const config = preset(client);
    config.dns.hosts = "host.example = 192.0.2.5";
    store.state.project.clients[client] = config;

    const custom = "[Custom]\nsetting = one\n";
    const general = await store.generateSectionPreview("general");
    store.state.sectionDraft = general.text + "custom-flag = yes\n" + custom;
    const saved = await store.applySectionEdit();
    assert.deepEqual(saved.errors, []);
    assert.equal(saved.exactMatch, false);
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "");
    const dns = await store.generateSectionPreview("dns");
    store.state.sectionDraft = dns.text.replace(/dns-server = .+/, "dns-server = 192.0.2.6");
    assert.deepEqual((await store.applySectionEdit()).errors, []);
    const baseline = await store.generatePreview("template", false);
    assert.match(baseline.text, /custom-flag = yes/);
    assert.deepEqual(parseIni(baseline.text).Custom, ["setting = one"]);
    assert.equal(store.cfg.value.dns.servers, "192.0.2.6");
    assert.equal(store.cfg.value.dns.hosts, "host.example = 192.0.2.5");

    await store.savePreviewEdit(baseline.text.replace("setting = one", "setting = two"));
    store.cfg.value.dns.servers = "192.0.2.7";
    const regenerated = await store.generatePreview("template", false);
    assert.deepEqual(parseIni(regenerated.text).Custom, ["setting = two"]);
    assert.match(regenerated.text, /dns-server = 192\.0\.2\.7/);
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "");
  });

  test(client + ": deleting a generated directive is not reported as a successful form round trip", async (t) => {
    const store = createSubGraftStore();
    t.after(() => store.dispose());
    store.state.project.client = client;
    store.state.project.clients[client] = preset(client);
    const general = await store.generateSectionPreview("general");
    const key = client === "loon" ? /^ip-mode = .+\n/m : /^ipv6 = .+\n/m;
    assert.match(general.text, key);
    store.state.sectionDraft = general.text.replace(key, "");
    const saved = await store.applySectionEdit();
    assert.equal(saved.exactMatch, false);
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "general");
    assert.doesNotMatch((await store.generateSectionPreview("dns")).text, key);
  });
}

test("Quantumult X: built-ins and device lists survive the actual publish and pull pipeline", async (t) => {
  const origin = await localServer(t);
  const rows = [
    "FILTER_LAN, tag=LAN, inserted-resource=true, enabled=true",
    "FILTER_REGION, tag=CN, force-policy=direct, inserted-resource=true, enabled=true",
    "https://rules.example/demo.list, tag=demo, require-devices=ID1, ID2, enabled=true",
  ];
  const text = "[filter_remote]\n" + rows.join("\n") + "\n[filter_local]\nfinal,direct";
  const { config, errors } = syncSectionToConfig(qx, "rules", text, preset(qx));
  assert.deepEqual(errors, []);
  const publish = (client, config) => fetch(origin + "/api/publish", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client, config }),
  });
  const response = await publish(qx, config);
  assert.equal(response.status, 201);
  const { readToken } = await response.json();
  const pull = await fetch(origin + "/s/" + readToken);
  assert.equal(pull.status, 200);
  assert.deepEqual(parseIni(await pull.text()).filter_remote, rows);
  const loon = preset("loon");
  loon.rules.find((r) => r.type === "ruleset").sources[0].url = "FILTER_LAN";
  assert.equal((await publish("loon", loon)).status, 400);
  config.rules[0].sources[0].url = "FILTER_OTHER";
  assert.equal((await publish(qx, config)).status, 400);
});

test("Quantumult X: SSID qualifiers stay attached to DNS servers, not separate server rows", () => {
  const dns = "[dns]\nno-system\nserver = 192.0.2.1, included_ssids=Lab, Office\nserver = 192.0.2.2, excluded_ssids=Lab, Office";
  const synced = syncSectionToConfig(qx, "dns", dns, preset(qx));
  assert.deepEqual(synced.errors, []);
  assert.deepEqual(parseIni(compile(synced.config, qx).text).dns, parseIni(dns).dns);
  for (const line of ["server = [2001:db8::1", "server = 2001:db8::1]", "doq-server = quic://example.invalid:0"]) {
    const text = "[dns]\nno-system\n" + line;
    assert.match(validateEditor({ client: qx, scope: "preview", text }).errors[0], /no-system/);
  }
});

for (const client of ["loon", "shadowrocket"]) {
  test(client + ": editing only [Host] leaves the next DNS form edit effective", async (t) => {
    const store = createSubGraftStore();
    t.after(() => store.dispose());
    store.state.project.client = client;
    store.state.project.clients[client] = preset(client);
    const before = await store.generateSectionPreview("dns");
    store.state.sectionDraft = "[Host]\nhost.example = 192.0.2.1\n";
    assert.deepEqual((await store.applySectionEdit()).errors, []);
    assert.equal(store.cfg.value.sectionOverrides.dns, undefined);
    store.cfg.value.dns.hosts = "host.example = 192.0.2.2";
    const after = await store.generateSectionPreview("dns");
    assert.deepEqual(parseIni(after.text).General, parseIni(before.text).General);
    assert.deepEqual(parseIni(after.text).Host, ["host.example = 192.0.2.2"]);
  });
}

test("Quantumult X: dynamic publication checks the effective DNS before issuing a link", async (t) => {
  const origin = await localServer(t);
  const config = preset(qx);
  config.inlineNodes = true;
  Object.assign(config.dns, { noSystem: true, doh: "", doq: "", servers: "" });
  const publish = () => fetch(origin + "/api/publish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client: qx, config, sources: [{ id: "demo", name: "Demo", url: "https://source.invalid/demo" }] }),
  });
  const rejected = await publish();
  assert.equal(rejected.status, 400);
  assert.match((await rejected.json()).error, /no-system/);
  config.nativeExtensionEntries.dns.push({ id: "dns", values: "[dns]\nserver = 192.0.2.1" });
  assert.equal((await publish()).status, 201);
});

test("Quantumult X: live validation and saved section expose non-blocking timeout warnings", async (t) => {
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.client = qx;
  store.state.project.clients[qx] = preset(qx);
  const section = await store.generateSectionPreview("general");
  store.state.sectionDraft = section.text.replace("server_check_timeout = 3000", "server_check_timeout = 6000");
  const saved = await store.applySectionEdit({ closeModal: false });
  assert.deepEqual(saved.errors, []);
  assert.match(saved.warnings[0], /5000/);
  assert.deepEqual(store.state.sectionPreviewResult.warnings, saved.warnings);
  const draft = (await store.generatePreview("template", false)).text;
  const edited = draft.replace("server_check_timeout = 6000", "server_check_timeout = 3000");
  assert.ok(store.validatePreviewExport(draft).warnings.some((message) => message.includes("5000")));
  assert.ok(!store.validatePreviewExport(edited).warnings.some((message) => message.includes("5000")));
  assert.match(validateEditor({ client: qx, scope: "full", text: "[dns]\nno-system" }).errors[0], /no-system/);
});

async function publishAndPull(origin, client, config) {
  const response = await fetch(origin + "/api/publish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client, config }),
  });
  const result = await response.json();
  assert.equal(response.status, 201, result.error);
  const pull = await fetch(origin + "/s/" + result.readToken);
  assert.equal(pull.status, 200);
  return parseIni(await pull.text());
}

for (const client of ["loon", "shadowrocket"]) {
  test(client + ": later section and full edits do not resurrect a deleted General directive", async (t) => {
    const store = createSubGraftStore();
    t.after(() => store.dispose());
    store.state.project.client = client;
    store.state.project.clients[client] = preset(client);
    const general = await store.generateSectionPreview("general");
    const key = client === "loon" ? /^ip-mode = .+\n/m : /^ipv6 = .+\n/m;
    store.state.sectionDraft = general.text.replace(key, "") + "custom-flag = yes\n";
    assert.equal((await store.applySectionEdit()).exactMatch, false);
    const dns = await store.generateSectionPreview("dns");
    store.state.sectionDraft = dns.text.replace(/dns-server = .+/, "dns-server = 192.0.2.1");
    const edit = await store.applySectionEdit();
    assert.deepEqual(edit.errors, []);
    assert.equal(edit.exactMatch, false);
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "general");
    for (const address of ["192.0.2.2", "192.0.2.3"]) {
      const before = await store.generatePreview("template", false);
      assert.doesNotMatch(before.text, key);
      await store.savePreviewEdit(before.text.replace(/dns-server = .+/, "dns-server = " + address));
      const after = await store.generatePreview("template", false);
      assert.doesNotMatch(after.text, key);
      assert.ok(parseIni(after.text).General.includes("dns-server = " + address));
      assert.match(after.text, /custom-flag = yes/);
    }
    const origin = await localServer(t);
    const pulled = await publishAndPull(origin, client, store.cfg.value);
    assert.deepEqual(pulled.General, parseIni((await store.generatePreview("template", false)).text).General);
    const restored = await store.generateSectionPreview("general");
    store.state.sectionDraft = restored.text + general.text.match(key)[0];
    assert.deepEqual((await store.applySectionEdit()).errors, []);
    assert.equal(generalLock(client, store.cfg.value.sectionOverrides), "");
    store.cfg.value.dns.servers = "192.0.2.4";
    const live = await store.generateSectionPreview("general");
    assert.match(live.text, /dns-server = 192\.0\.2\.4/);
    assert.match(live.text, /custom-flag = yes/);
  });

  test(client + ": DNS-only and Host-only pastes keep unrelated raw General rows and omissions", () => {
    const config = preset(client);
    const rows = ["dns-server = 192.0.2.1", "test-timeout = 7", "custom-key = value"];
    config.sectionOverrides.dns = "[General]\n" + rows.join("\n");
    const host = syncSectionToConfig(client, "dns", "[Host]\nexample.invalid = 192.0.2.2", config);
    const compiled = parseIni(compile(host.config, client).text);
    assert.deepEqual(compiled.General, rows);
    assert.deepEqual(compiled.Host, ["example.invalid = 192.0.2.2"]);
    const dns = syncSectionToConfig(client, "dns", "[General]\ndns-server = 192.0.2.3", host.config);
    assert.deepEqual(parseIni(compile(dns.config, client).text).General, ["dns-server = 192.0.2.3", ...rows.slice(1)]);
  });

  test(client + ": unmarked sibling-only overrides keep General editable through DNS and publication", async (t) => {
    const config = preset(client);
    const expected = parseIni(compile(config, client).text).General;
    // The first shared-editor build stored this exact fragment without generalMode.
    config.sectionOverrides = { general: "[Module]\nfoo = bar\n" };
    assert.equal(generalLock(client, config.sectionOverrides), "");
    assert.deepEqual(parseIni(compile(config, client).text).General, expected);
    const baselineText = compileSection(config, client, "dns").text;
    const edited = syncSectionToConfig(client, "dns",
      baselineText.replace(/dns-server = .+/, "dns-server = 192.0.2.43"), config, [], { baselineText });
    assert.deepEqual(edited.errors, []);
    assert.equal(generalLock(client, edited.config.sectionOverrides), "");
    const pulled = await publishAndPull(await localServer(t), client, edited.config);
    assert.deepEqual(pulled.Module, ["foo = bar"]);
    assert.deepEqual(pulled.General, expected.map((line) => line.replace(/^dns-server = .+/, "dns-server = 192.0.2.43")));
    config.sectionOverrides.general += "[gEnErAl]\n";
    assert.equal(generalLock(client, config.sectionOverrides), "general");
    assert.equal(parseIni(compile(config, client).text).General, undefined);
  });

  test(client + ": old extra-only General text replaces the section, new additions stay additive on reload", async (t) => {
    const origin = await localServer(t);
    const row = client === "loon" ? "ipv6-vif = auto" : "local-ipv4 = 192.0.2.20";
    const reload = (cfg) => validateProject(JSON.parse(JSON.stringify({
      schemaVersion: 1, client, clients: { ...newProject().clients, [client]: cfg },
    }))).clients[client];
    const config = preset(client);
    const legacy = reload({ ...config, sectionOverrides: { general: "[General]\n" + row } });
    assert.equal(generalLock(client, legacy.sectionOverrides), "general");
    assert.deepEqual(parseIni(compile(legacy, client).text).General, [row]);
    assert.deepEqual((await publishAndPull(origin, client, legacy)).General, [row]);
    const saved = syncSectionToConfig(client, "general", "[General]\n" + row + "\nother = yes", legacy);
    assert.deepEqual(parseIni(compile(saved.config, client).text).General, [row, "other = yes"]);

    const baselineText = compileSection(config, client, "general").text;
    const added = syncSectionToConfig(client, "general", baselineText + row, config, [], { baselineText });
    const restored = reload(added.config);
    assert.equal(generalLock(client, restored.sectionOverrides), "");
    restored.dns.servers = "192.0.2.25";
    const next = await publishAndPull(origin, client, restored);
    assert.ok(next.General.includes("dns-server = 192.0.2.25"));
    assert.equal(next.General.filter((value) => value === row).length, 1);
    const stripped = syncSectionToConfig(client, "general", baselineText, restored);
    assert.deepEqual(stripped.config.sectionOverrides, {});
  });
}

test("Quantumult X: filter_remote spacing must not pin a stale force-policy over later form edits", async (t) => {
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.client = qx;
  store.state.project.clients[qx] = preset(qx);
  const origin = await localServer(t);
  await store.generateSectionPreview("rules");
  const rows = [
    "FILTER_LAN, tag=LAN,force-policy=direct, enabled=true",
    'FILTER_REGION,tag=CN, custom-option="a, b", force-policy=direct, enabled=true',
  ];
  store.state.sectionDraft = "[filter_remote]\n" + rows.join("\n") + "\n[filter_local]\nfinal,direct";
  const edit = await store.applySectionEdit();
  assert.deepEqual(edit.errors, []);
  assert.equal(edit.exactMatch, true);
  assert.equal(store.cfg.value.sectionOverrides.rules, undefined);
  for (const rule of store.cfg.value.rules) rule.policy = "";
  const pulled = await publishAndPull(origin, qx, store.cfg.value);
  assert.deepEqual(pulled.filter_local, ["final,direct"]);
  assert.deepEqual(pulled.filter_remote, [
    "FILTER_LAN, tag=LAN, enabled=true",
    'FILTER_REGION, tag=CN, custom-option="a, b", enabled=true',
  ]);
  store.cfg.value.rules[0].policy = "PROXY";
  const updated = await publishAndPull(origin, qx, store.cfg.value);
  assert.equal(updated.filter_remote[0], "FILTER_LAN, tag=LAN, force-policy=proxy, enabled=true");
  assert.equal(updated.filter_remote[1], pulled.filter_remote[1]);
});

test("Quantumult X: SSID-only no-system resolvers warn without blocking deliberate restrictions", async (t) => {
  const store = createSubGraftStore();
  t.after(() => store.dispose());
  store.state.project.client = qx;
  store.state.project.clients[qx] = preset(qx);
  await store.generateSectionPreview("dns");
  const text = "[dns]\nno-system\nserver = 192.0.2.1, included_ssids=Office";
  store.state.sectionDraft = text;
  const saved = await store.applySectionEdit({ closeModal: false });
  assert.deepEqual(saved.errors, []);
  assert.match(saved.warnings[0], /SSID/);
  assert.deepEqual(store.state.sectionPreviewResult.warnings, saved.warnings);
  assert.match(compileSection(store.cfg.value, qx, "dns").warnings[0], /SSID/);
  assert.match(validateEditor({ client: qx, scope: "preview", text }).warnings[0], /SSID/);
  assert.doesNotThrow(() => validatePublishedArtifact(qx, text));
  for (const resolver of ["doh-server = https://dns.invalid/query", "doq-server = quic://dns.invalid:853"]) {
    const warning = validateEditor({ client: qx, scope: "preview", text: "[dns]\nno-system\n" + resolver + ", excluded_ssids=Lab" });
    assert.match(warning.warnings[0], /SSID/);
    assert.deepEqual(validateEditor({ client: qx, scope: "preview", text: text + "\n" + resolver }).warnings || [], []);
  }
  store.state.sectionDraft = text + "\nserver = 192.0.2.2";
  assert.deepEqual((await store.applySectionEdit({ closeModal: false })).errors, []);
  assert.deepEqual(store.state.sectionPreviewResult.warnings, []);
});
