import test from "node:test";
import assert from "node:assert/strict";
import { compile, parseNodes, parseIni, extractConfigSection } from "../src/server/compiler.mjs";
import { createPreset } from "../src/server/presets.mjs";
import { clashToXray } from "../src/server/xray.mjs";
import { schemaAt } from "../src/shared/config-schema.js";
import { newProject, validateProject, defaultClient, stripSecrets, ruleTypesFor } from "../src/shared/model.js";
import { editorCompletion } from "../src/studio/editor-completion.js";

const completion = (client, format, text, scope = "preview", section) =>
  editorCompletion(text, text.length, { client, format, scope, section });

test("completions follow client, native section, protocol, value and schema kinds", () => {
  const xray = completion("xray", "json", '{"outbounds":[{"protocol":"vless","streamSettings":{"network":"ws","wsSettings":{"pa');
  assert.ok(xray.fields.includes("path"));
  assert.equal(xray.insert("path"), '"path": ');
  assert.equal(xray.kinds.path, "str");
  assert.doesNotMatch(xray.fields.join(" "), /grpcSettings|server_port/);

  const mode = completion("xray", "json", '{"routing":{"domainStrategy":"IP');
  assert.ok(mode.fields.includes("IPIfNonMatch"));
  assert.equal(mode.insert("IPIfNonMatch"), '"IPIfNonMatch"');
  assert.equal(mode.kinds.IPIfNonMatch, "val");

  const singbox = completion("singbox", "json", '{"route":{"rules":[{"action":"sniff","sni');
  assert.ok(singbox.fields.includes("sniffer"));

  const yaml = completion("mihomo", "yaml", "dns:\n  fallback-filter:\n    geo");
  assert.ok(yaml.fields.includes("geoip-code"));
  assert.ok(!yaml.fields.includes("fake-ip-range"));

  const mihomoGeox = completion("mihomo", "yaml", "geox-url:\n  geo");
  assert.ok(mihomoGeox.fields.includes("geoip"));
  assert.ok(mihomoGeox.fields.includes("geosite"));

  const mihomoFp = completion("mihomo", "yaml", "global-client-fingerprint: ch");
  assert.ok(mihomoFp.fields.includes("chrome"));

  const qx = completion("quantumultx", "conf", "[dns]\nprefer");
  assert.equal(qx.insert("prefer-doh3"), "prefer-doh3");
  assert.ok(qx.fields.includes("prefer-doh3"));

  const loon = completion("loon", "conf", "[Remote Proxy]\nhttps://example.net/proxy, en");
  assert.ok(loon.fields.includes("enabled"));
  assert.equal(loon.insert("enabled"), "enabled=");

  const loonOptVal = completion("loon", "conf", "[Remote Proxy]\nhttps://example.net/proxy, enabled=t");
  assert.ok(loonOptVal.fields.includes("true"));

  const shadowrocket = completion("shadowrocket", "conf", "[General]\nprefer");
  assert.ok(shadowrocket.fields.includes("prefer-ipv6"));

  const section = completion("xray", "json", '{"', "section-preview", "dns");
  assert.deepEqual(section.fields, ["dns", "fakedns"]);
});

test("sing-box presents both composed DNS rule and route rule forms", () => {
  const fields = (path, data) => schemaAt("singbox", path, data).properties;
  const dnsRule = fields(["dns", "rules", 0], { dns: { rules: [{ action: "reject", domain: "example.net" }] } });
  assert.ok(dnsRule.domain);
  assert.ok(dnsRule.method);
  assert.equal(dnsRule.server, undefined);
  const logical = fields(["route", "rules", 0], { route: { rules: [{ type: "logical", mode: "and", action: "route" }] } });
  assert.ok(logical.mode && logical.rules && logical.outbound);
  assert.equal(logical.domain, undefined);
});

test("Xray client presets, visual fields, routing rules, balancers and secrets compile cleanly", () => {
  const project = newProject();
  delete project.clients.xray;
  const migrated = validateProject(project);
  assert.equal(migrated.clients.xray.templateId, "realip");
  assert.deepEqual(migrated.uiOrder.xray.inboundEntries, ["socks", "http", "tun", "dns"]);
  assert.ok(ruleTypesFor("xray").some(([t]) => t === "geosite"));

  const realip = createPreset("xray", "realip");
  const base = compile(realip, "xray").config;
  assert.deepEqual(base.inbounds.map(inbound => [inbound.protocol, inbound.listen]), [["socks", "127.0.0.1"], ["http", "127.0.0.1"]]);
  assert.equal(base.fakedns, undefined);

  const fakeip = createPreset("xray", "fakeip");
  const fakeCompiled = compile(fakeip, "xray");
  assert.deepEqual(fakeCompiled.errors, []);
  assert.equal(fakeCompiled.config.dns.servers[0], "fakedns");
  assert.ok(fakeCompiled.config.fakedns.length >= 1);
  assert.ok(fakeCompiled.config.inbounds.some(inb => inb.tag === "dns-in" && inb.protocol === "tunnel"));
  assert.ok(fakeCompiled.config.outbounds.some(out => out.tag === "dns-out" && out.protocol === "dns"));

  const nodes = clashToXray([{ name: "Example", type: "trojan", server: "example.net", port: 443, password: "sample" }]);
  realip.nodes = parseNodes(JSON.stringify({ ...base, outbounds: [...nodes, ...base.outbounds] }), "xray");
  realip.inbound.socksPort = 10818;
  realip.inbound.socksAuth = "password";
  realip.inbound.socksUsername = "alice";
  realip.inbound.socksPassword = "secret-password";
  realip.inbound.tun = true;
  realip.outbound.fragmentEnabled = true;
  realip.outbound.muxEnabled = true;
  realip.outbound.rejectResponse = "http";
  realip.routing.domainStrategy = "IPIfNonMatch";
  realip.balancers = [{ id: "b1", tag: "auto-bal", selector: "Example", strategy: "leastPing", fallbackTag: "DIRECT" }];
  realip.general.observatoryEnabled = true;
  realip.general.observatorySubjectSelector = "Example";
  realip.panel.enabled = true;
  realip.panel.statsEnabled = true;
  realip.panel.metricsEnabled = true;

  const output = compile(realip, "xray", { mode: "full" });
  assert.deepEqual(output.errors, []);
  assert.equal(output.config.outbounds[0].tag, "Example");
  assert.equal(output.config.outbounds[0].mux.enabled, true);
  assert.equal(output.config.inbounds.find(i => i.tag === "socks-in").port, 10818);
  assert.ok(output.config.inbounds.some(i => i.protocol === "tun"));
  assert.equal(output.config.routing.domainStrategy, "IPIfNonMatch");
  assert.equal(output.config.routing.balancers[0].tag, "auto-bal");
  assert.ok(output.config.observatory);
  assert.ok(output.config.api);
  assert.ok(output.config.stats);
  assert.ok(output.config.metrics);

  const generalSec = extractConfigSection(output, "xray", "general");
  assert.ok(JSON.parse(generalSec.text).log);
  assert.ok(JSON.parse(generalSec.text).observatory);

  const saved = stripSecrets({ clients: { xray: realip } }).clients.xray;
  assert.equal(saved.inbound.socksPassword, "");
  assert.equal(saved.inbound.socksUsername, "");
  assert.deepEqual(saved.nodes, []);
});

test("visualized schema fields compile accurately for Mihomo, sing-box, and iOS clients", () => {
  // Mihomo
  const mihomo = defaultClient("mihomo");
  mihomo.templateId = "custom";
  mihomo.general.mode = "global";
  mihomo.general.findProcessMode = "always";
  mihomo.general.tcpConcurrent = true;
  mihomo.general.globalClientFingerprint = "chrome";
  mihomo.general.snifferEnable = true;
  mihomo.general.ntpEnable = true;
  mihomo.general.geodataMode = true;
  mihomo.general.geoxGeoip = "https://example.com/geoip.dat";
  mihomo.dns.preferH3 = true;
  mihomo.dns.cacheAlgorithm = "arc";
  mihomo.dns.hosts = "dns.google = 8.8.8.8";
  mihomo.inbound.httpPort = 7891;
  mihomo.inbound.tun = true;
  mihomo.inbound.gso = true;
  mihomo.panel.enabled = true;
  mihomo.panel.corsOrigins = "*";
  const mOut = compile(mihomo, "mihomo");
  assert.deepEqual(mOut.errors, []);
  assert.equal(mOut.config.mode, "global");
  assert.equal(mOut.config["find-process-mode"], "always");
  assert.equal(mOut.config["tcp-concurrent"], true);
  assert.equal(mOut.config["global-client-fingerprint"], "chrome");
  assert.equal(mOut.config.sniffer.enable, true);
  assert.equal(mOut.config.ntp.enable, true);
  assert.equal(mOut.config["geox-url"].geoip, "https://example.com/geoip.dat");
  assert.equal(mOut.config.dns["prefer-h3"], true);
  assert.equal(mOut.config.dns["cache-algorithm"], "arc");
  assert.equal(mOut.config.hosts["dns.google"], "8.8.8.8");
  assert.equal(mOut.config.port, 7891);
  assert.equal(mOut.config.tun.gso, true);
  assert.deepEqual(mOut.config["external-controller-cors"]["allow-origins"], ["*"]);

  // sing-box 1.15
  const sb = createPreset("singbox", "realip");
  sb.general.certStore = "mozilla";
  sb.general.ntpEnabled = true;
  sb.general.storeDns = true;
  sb.route.findProcess = true;
  sb.route.defaultNetworkStrategy = "hybrid";
  sb.dns.clientSubnet = "1.0.1.0/24";
  sb.panel.enabled = true;
  sb.panel.defaultMode = "rule";
  sb.panel.v2rayApiEnabled = true;
  const sOut = compile(sb, "singbox");
  assert.deepEqual(sOut.errors, []);
  assert.equal(sOut.config.certificate.store, "mozilla");
  assert.equal(sOut.config.ntp.enabled, true);
  assert.equal(sOut.config.experimental.cache_file.store_dns, true);
  assert.equal(sOut.config.route.find_process, true);
  assert.equal(sOut.config.route.default_network_strategy, "hybrid");
  assert.equal(sOut.config.dns.client_subnet, "1.0.1.0/24");
  assert.equal(sOut.config.experimental.clash_api.default_mode, "rule");
  assert.ok(sOut.config.experimental.v2ray_api);

  // Loon
  const loon = defaultClient("loon");
  loon.templateId = "custom";
  loon.general.allowWifiAccess = true;
  loon.general.disableStun = true;
  loon.general.skipProxy = "192.168.0.0/16\nlocalhost";
  const lOut = compile(loon, "loon");
  assert.deepEqual(lOut.errors, []);
  assert.ok(parseIni(lOut.text).General.includes("allow-wifi-access = true"));
  assert.ok(parseIni(lOut.text).General.includes("disable-stun = true"));
  assert.ok(parseIni(lOut.text).General.includes("skip-proxy = 192.168.0.0/16, localhost"));

  // Quantumult X
  const qx = defaultClient("quantumultx");
  qx.templateId = "custom";
  qx.general.dnsRejectDomainBehavior = "nxdomain";
  qx.general.icmpAutoReply = true;
  qx.dns.preferDoh3 = true;
  qx.dns.doq = "quic://dns.adguard-dns.com";
  const qOut = compile(qx, "quantumultx");
  assert.deepEqual(qOut.errors, []);
  assert.ok(parseIni(qOut.text).general.includes("dns_reject_domain_behavior = nxdomain"));
  assert.ok(parseIni(qOut.text).general.includes("icmp_auto_reply = true"));
  assert.ok(parseIni(qOut.text).dns.includes("prefer-doh3"));
  assert.ok(parseIni(qOut.text).dns.includes("doq-server = quic://dns.adguard-dns.com"));

  // Shadowrocket
  const sr = defaultClient("shadowrocket");
  sr.templateId = "custom";
  sr.general.preferIpv6 = true;
  sr.dns.dnsFallbackSystem = true;
  const srOut = compile(sr, "shadowrocket");
  assert.deepEqual(srOut.errors, []);
  assert.ok(parseIni(srOut.text).General.includes("prefer-ipv6 = true"));
  assert.ok(parseIni(srOut.text).General.includes("dns-fallback-system = true"));
});
