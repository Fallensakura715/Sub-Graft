import {
  lines,
  fileTag,
  isEntryEnabled,
  migrateLegacySingboxInbounds,
} from "../../shared/model.js";
import {
  DIALER_JSON_KEYS,
  addArrayComment,
  applySingboxDialerFields,
  customRules,
  deepMerge,
  formatDuration,
  members,
  optInt,
  parseHostsMap,
  parseJsonc,
  sectionError,
  shiftArrayComments,
  sources,
} from "./shared.mjs";

const REMOVED_OUTBOUND_TYPES = new Set(["block", "dns"]);
const GROUP_NON_DIRECT_KEYS = [
  "outbounds",
  "default",
  "url",
  "interval",
  "tolerance",
  "idle_timeout",
  "interrupt_exist_connections",
];
const PROTOCOL_SERVER_KEYS = [
  "server",
  "server_port",
  "username",
  "password",
  "uuid",
  "method",
  "network",
];

function buildSingboxDnsServer(s, { outboundRef, dnsRef }) {
  const o = structuredClone(s.native || {});
  o.type = s.type;
  o.tag = s.tag;
  if (s.type === "fakeip") {
    delete o.server;
    delete o.server_port;
    delete o.path;
    delete o.domain_resolver;
    delete o.detour;
    delete o.predefined;
    delete o.interface;
    if (s.inet4) o.inet4_range = s.inet4;
    else delete o.inet4_range;
    if (s.inet6) o.inet6_range = s.inet6;
    else delete o.inet6_range;
    return o;
  }
  if (s.type === "local") {
    delete o.server;
    delete o.server_port;
    delete o.path;
    delete o.domain_resolver;
    delete o.detour;
    delete o.inet4_range;
    delete o.inet6_range;
    delete o.predefined;
    delete o.interface;
    return o;
  }
  if (s.type === "hosts") {
    delete o.server;
    delete o.server_port;
    delete o.domain_resolver;
    delete o.detour;
    delete o.inet4_range;
    delete o.inet6_range;
    delete o.interface;
    const mapped = parseHostsMap(s.predefined);
    if (mapped) o.predefined = mapped;
    else delete o.predefined;
    if (s.hostsPath)
      o.path =
        lines(s.hostsPath).length > 1
          ? lines(s.hostsPath)
          : s.hostsPath.trim();
    else delete o.path;
    return o;
  }
  if (s.type === "dhcp") {
    delete o.server;
    delete o.server_port;
    delete o.path;
    delete o.inet4_range;
    delete o.inet6_range;
    delete o.predefined;
    if (s.interfaceName) o.interface = s.interfaceName;
    else delete o.interface;
    if (s.detour) o.detour = outboundRef(s.detour);
    else delete o.detour;
    if (s.resolver) o.domain_resolver = dnsRef(s.resolver);
    else delete o.domain_resolver;
    return o;
  }
  delete o.inet4_range;
  delete o.inet6_range;
  delete o.predefined;
  delete o.interface;
  o.server = s.server;
  if (s.port) o.server_port = +s.port;
  else delete o.server_port;
  if (["https", "h3"].includes(s.type)) o.path = s.path || "/dns-query";
  else delete o.path;
  if (s.detour) o.detour = outboundRef(s.detour);
  else delete o.detour;
  if (s.resolver) o.domain_resolver = dnsRef(s.resolver);
  else delete o.domain_resolver;
  return o;
}

function buildSingboxDnsRule(r, { d, dnsRef }) {
  if (r.type === "custom") return customRules(r, "singbox");
  const o = structuredClone(r.nativeRule || {}),
    matchKeys = [
      "domain",
      "domain_suffix",
      "domain_keyword",
      "domain_regex",
      "ip_cidr",
      "process_name",
      "port",
      "query_type",
      "rule_set",
      "clash_mode",
      "network",
      "protocol",
    ];
  if (r.type !== "native") {
    for (const key of matchKeys) delete o[key];
    const values = lines(r.values);
    if (r.type === "clash_mode") o.clash_mode = values[0];
    else o[r.type] = values.map((v) => (r.type === "port" ? +v : v));
    if (r.type === "rule_set" && typeof r.nativeRule?.clash_mode === "string") {
      const mode = r.nativeRule.clash_mode.trim();
      if (mode) o.clash_mode = mode;
    }
  }
  delete o.strategy;
  const prevServer = o.server;
  const explicitAction = String(r.action || "").trim();
  const effectiveAction = explicitAction || "route";
  if (explicitAction) o.action = explicitAction;
  else delete o.action;
  delete o.server;
  delete o.method;
  delete o.no_drop;
  delete o.rcode;
  delete o.answer;
  if (effectiveAction === "route") {
    o.server = dnsRef(r.server || prevServer || d.final);
  } else if (effectiveAction === "reject") {
    if (r.rejectMethod && r.rejectMethod !== "default")
      o.method = r.rejectMethod;
    if (r.noDrop) o.no_drop = true;
  } else if (effectiveAction === "predefined") {
    if (r.rcode) o.rcode = r.rcode;
    const ans = lines(r.answer);
    if (ans.length) o.answer = ans;
  }
  if (r.disableCache) o.disable_cache = true;
  else delete o.disable_cache;
  if (r.disableOptimisticCache) o.disable_optimistic_cache = true;
  else delete o.disable_optimistic_cache;
  if (optInt(r.rewriteTtl) !== undefined) o.rewrite_ttl = optInt(r.rewriteTtl);
  else delete o.rewrite_ttl;
  if (r.clientSubnet) o.client_subnet = r.clientSubnet;
  else delete o.client_subnet;
  return [o];
}

function buildSingboxRouteRule(r, { c, outboundRef, dnsRef }) {
  if (r.type === "custom") return customRules(r, "singbox");
  const o = structuredClone(r.nativeRule || {}),
    keys = [
      "domain",
      "domain_suffix",
      "domain_keyword",
      "domain_regex",
      "ip_cidr",
      "process_name",
      "port",
      "network",
      "protocol",
      "clash_mode",
      "ip_is_private",
      "rule_set",
    ];
  if (r.type !== "native") {
    for (const key of keys) delete o[key];
    if (r.type === "ruleset") {
      o.rule_set = (r.sources || []).map(fileTag);
      if (typeof r.nativeRule?.clash_mode === "string") {
        const mode = r.nativeRule.clash_mode.trim();
        if (mode) o.clash_mode = mode;
      }
    } else if (r.type === "clash_mode") o.clash_mode = lines(r.values)[0];
    else if (r.type !== "all")
      o[r.type] = lines(r.values).map((v) => (r.type === "port" ? +v : v));
  }
  const explicitAction = String(r.action || "").trim();
  const effectiveAction =
    explicitAction ||
    (r.policy === "REJECT"
      ? "reject"
      : r.action !== "" && r.nativeRule?.action
        ? String(r.nativeRule.action)
        : "route");
  delete o.action;
  delete o.outbound;
  delete o.method;
  delete o.no_drop;
  delete o.sniffer;
  delete o.timeout;
  delete o.server;
  delete o.strategy;
  if (explicitAction) {
    o.action = explicitAction;
  } else if (effectiveAction !== "route") {
    o.action = effectiveAction;
  }
  if (effectiveAction === "route") {
    o.outbound = outboundRef(r.policy || c.final || "DIRECT");
  } else if (effectiveAction === "bypass") {
    if (r.policy && r.policy !== "REJECT") o.outbound = outboundRef(r.policy);
  } else if (effectiveAction === "reject") {
    if (r.rejectMethod && r.rejectMethod !== "default")
      o.method = r.rejectMethod;
    if (r.noDrop) o.no_drop = true;
  } else if (effectiveAction === "sniff") {
    const sniffers = lines(r.sniffer);
    if (sniffers.length)
      o.sniffer = sniffers.length === 1 ? sniffers[0] : sniffers;
    if (r.actionTimeout) o.timeout = r.actionTimeout;
  } else if (effectiveAction === "resolve") {
    if (r.resolveServer) o.server = dnsRef(r.resolveServer);
    if (r.resolveStrategy) o.strategy = r.resolveStrategy;
  }
  return [o];
}

function buildSingboxOutbound(g, baseObj = {}, { c, outboundRef, dnsRef }) {
  if (g.type === "custom") {
    const parsed = parseJsonc(String(g.values || "").trim());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw sectionError("groups", "自定义出站须为 JSON 对象");
    }
    return parsed;
  }

  if (g.type === "select" || g.type === "url-test") {
    const obj =
      baseObj?.type === "selector" || baseObj?.type === "urltest"
        ? structuredClone(baseObj)
        : {};
    for (const k of DIALER_JSON_KEYS) delete obj[k];
    for (const k of PROTOCOL_SERVER_KEYS) delete obj[k];
    obj.type = g.type === "select" ? "selector" : "urltest";
    obj.tag = g.name;
    obj.outbounds = members(g, c)
      .filter((m) => m !== "REJECT")
      .map(outboundRef);
    if (g.type === "select") {
      delete obj.url;
      delete obj.interval;
      delete obj.tolerance;
      delete obj.idle_timeout;
      if (g.defaultMember) obj.default = outboundRef(g.defaultMember);
      else delete obj.default;
    } else {
      delete obj.default;
      obj.url = g.url || "https://www.gstatic.com/generate_204";
      obj.interval = formatDuration(g.interval, "300s");
      if (optInt(g.tolerance) !== undefined) obj.tolerance = optInt(g.tolerance);
      else delete obj.tolerance;
      if (g.idleTimeout) obj.idle_timeout = String(g.idleTimeout).trim();
      else delete obj.idle_timeout;
    }
    if (g.interruptExistConnections) obj.interrupt_exist_connections = true;
    else delete obj.interrupt_exist_connections;
    return obj;
  }

  if (g.type === "direct") {
    const obj = baseObj?.type === "direct" ? structuredClone(baseObj) : {};
    for (const k of GROUP_NON_DIRECT_KEYS) delete obj[k];
    for (const k of PROTOCOL_SERVER_KEYS) delete obj[k];
    obj.type = "direct";
    obj.tag = g.name;
    applySingboxDialerFields(obj, g, { outboundRef, dnsRef });
    return obj;
  }

  let obj = baseObj?.type === g.type ? structuredClone(baseObj) : {};
  for (const k of GROUP_NON_DIRECT_KEYS) delete obj[k];
  obj.type = g.type;
  obj.tag = g.name;
  if (g.server) obj.server = String(g.server).trim();
  else delete obj.server;
  const sp = optInt(g.serverPort ?? g.server_port ?? g.port);
  if (sp !== undefined) obj.server_port = sp;
  else delete obj.server_port;
  if (g.username) obj.username = String(g.username);
  else delete obj.username;
  if (g.password) obj.password = String(g.password);
  else delete obj.password;
  if (g.uuid) obj.uuid = String(g.uuid).trim();
  else delete obj.uuid;
  if (g.method) obj.method = String(g.method).trim();
  else delete obj.method;
  if (g.network) obj.network = String(g.network).trim();
  else delete obj.network;
  applySingboxDialerFields(obj, g, { outboundRef, dnsRef });
  if (String(g.values || "").trim()) {
    const extra = parseJsonc(String(g.values).trim());
    if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
      throw sectionError("groups", "出站 " + g.name + " 的额外 JSON 须为对象");
    }
    obj = deepMerge(obj, extra);
  }
  return obj;
}

function buildSingboxInbound(item) {
  if (item.type === "custom") {
    return parseJsonc(String(item.values || "").trim());
  }
  const baseInb =
    item.native && (!item.native.type || item.native.type === item.type)
      ? structuredClone(item.native)
      : {};
  if (item.type === "tun") {
    const tun = {
      ...baseInb,
      type: "tun",
      tag: String(item.tag || "tun-in").trim(),
      ...(item.device ? { interface_name: item.device } : {}),
      address: lines(item.address),
      mtu: +item.mtu || 1500,
      auto_route: item.autoRoute !== false,
      strict_route: Boolean(item.strictRoute),
      dns_mode: item.dnsMode || "hijack",
    };
    delete tun.stack;
    if (!item.device) delete tun.interface_name;
    if (item.autoRedirect) tun.auto_redirect = true;
    else delete tun.auto_redirect;
    if (lines(item.dnsAddress).length)
      tun.dns_address =
        lines(item.dnsAddress).length === 1
          ? lines(item.dnsAddress)[0]
          : lines(item.dnsAddress);
    else delete tun.dns_address;
    if (item.udpTimeout) tun.udp_timeout = item.udpTimeout;
    else delete tun.udp_timeout;
    if (item.udpMapping) tun.udp_mapping = true;
    else delete tun.udp_mapping;
    if (lines(item.routeExclude).length)
      tun.route_exclude_address = lines(item.routeExclude);
    else delete tun.route_exclude_address;
    if (lines(item.routeAddress).length)
      tun.route_address = lines(item.routeAddress);
    else delete tun.route_address;
    return tun;
  }
  const obj = {
    ...baseInb,
    type: item.type,
    tag: String(item.tag || item.type + "-in").trim(),
    listen: item.listen || "127.0.0.1",
    listen_port: +item.port,
  };
  if (["mixed", "socks", "http"].includes(item.type)) {
    if (item.username && item.password)
      obj.users = [{ username: item.username, password: item.password }];
    else delete obj.users;
  }
  if (["mixed", "http"].includes(item.type)) {
    if (item.setSystemProxy) obj.set_system_proxy = true;
    else delete obj.set_system_proxy;
  }
  if (["mixed", "socks", "http"].includes(item.type)) {
    if (item.tcpFastOpen) obj.tcp_fast_open = true;
    else delete obj.tcp_fast_open;
  }
  if (item.type === "mixed") {
    if (item.tcpMultiPath) obj.tcp_multi_path = true;
    else delete obj.tcp_multi_path;
  }
  if (["mixed", "socks"].includes(item.type)) {
    if (item.udpFragment) obj.udp_fragment = true;
    else delete obj.udp_fragment;
  }
  if (item.type === "direct") {
    if (item.network) obj.network = item.network;
    else delete obj.network;
    if (item.overrideAddress) obj.override_address = item.overrideAddress;
    else delete obj.override_address;
    if (optInt(item.overridePort) !== undefined)
      obj.override_port = optInt(item.overridePort);
    else delete obj.override_port;
  }
  if (item.type === "tproxy") {
    if (item.network) obj.network = item.network;
    else delete obj.network;
    if (item.udpMapping) obj.udp_mapping = true;
    else delete obj.udp_mapping;
  }
  return obj;
}

export function singboxConfig(c, rawConfig = null, comments = null) {
  const d = c.dns,
    i = c.inbound,
    p = c.panel,
    base = structuredClone(c.nativeBase || {}),
    managedTypes = new Set(["selector", "urltest", "direct"]);
  // sing-box 1.13+ removed `block` and `dns` special outbound types.
  const nativeOutbounds = (base.outbounds || []).filter(
    (o) => !REMOVED_OUTBOUND_TYPES.has(o?.type),
  );
  const allRawGroups = rawConfig?.groups || c.groups;
  const managedNativeTags = new Set(
    allRawGroups.map((g) => g.nativeTag || g.name).filter(Boolean),
  );
  const firstDirectGroup = c.groups.find((g) => g.type === "direct");
  const firstNativeDirect = nativeOutbounds.find(
    (o) => o.type === "direct" && !managedNativeTags.has(o.tag),
  );
  const direct = firstDirectGroup?.name || firstNativeDirect?.tag || "DIRECT";

  const groupMap = new Map(
      c.groups.map((g) => [g.nativeTag || g.name, g.name]),
    ),
    dnsMap = new Map(
      d.servers.filter((s) => s.native?.tag).map((s) => [s.native.tag, s.tag]),
    );
  const outboundRef = (tag) =>
    tag === "DIRECT" ? direct : groupMap.get(tag) || tag;
  const dnsRef = (tag) => dnsMap.get(tag) || tag;
  const ctx = { c, d, outboundRef, dnsRef };

  // DNS servers
  const servers = [];
  for (const [idx, s] of (rawConfig ? rawConfig.dns?.servers || [] : d.servers).entries()) {
    const active = rawConfig ? isEntryEnabled(rawConfig, "dns.servers", s, idx) : true;
    if (active) {
      servers.push(buildSingboxDnsServer(s, ctx));
    } else if (comments) {
      try {
        addArrayComment(
          comments,
          "dns.servers",
          servers.length,
          JSON.stringify(buildSingboxDnsServer(s, ctx), null, 2),
        );
      } catch {
        addArrayComment(
          comments,
          "dns.servers",
          servers.length,
          JSON.stringify({ type: s?.type, tag: s?.tag }, null, 2),
        );
      }
    }
  }

  // DNS rules
  const dnsRules = [];
  for (const [idx, r] of (rawConfig ? rawConfig.dns?.rules || [] : d.rules).entries()) {
    const active = rawConfig ? isEntryEnabled(rawConfig, "dns.rules", r, idx) : true;
    if (active) {
      dnsRules.push(...buildSingboxDnsRule(r, ctx));
    } else if (comments) {
      let blocks;
      try {
        blocks = buildSingboxDnsRule(r, ctx).map((item) =>
          JSON.stringify(item, null, 2),
        );
      } catch {
        const rawVal = String(r?.values || "").trim();
        blocks = rawVal ? [rawVal] : [];
      }
      for (const block of blocks) {
        addArrayComment(comments, "dns.rules", dnsRules.length, block);
      }
    }
  }

  // Route rules
  const enabledRouteRules = c.rules.filter((r) => r.enabled);
  const nativeRouteAnchors = c.nativeRouteAnchors || [
    ...(c.nativeRoutePrefix || []).map((rule) => ({ after: 0, rule })),
    ...(c.nativeRouteSuffix || []).map((rule) => ({
      after: enabledRouteRules.length,
      rule,
    })),
  ];
  const anchorsByPosition = new Map();
  for (const anchor of nativeRouteAnchors) {
    const position = Math.min(
      Math.max(0, Number(anchor.after) || 0),
      enabledRouteRules.length,
    );
    const entries = anchorsByPosition.get(position) || [];
    entries.push(anchor.rule);
    anchorsByPosition.set(position, entries);
  }

  const routeRules = [];
  const pushAnchors = (pos) => {
    for (const rule of anchorsByPosition.get(pos) || []) {
      routeRules.push(structuredClone(rule));
    }
  };
  let enabledRuleIdx = 0;
  pushAnchors(0);
  for (const [idx, r] of (rawConfig ? rawConfig.rules || [] : c.rules).entries()) {
    const active = rawConfig
      ? isEntryEnabled(rawConfig, "rules", r, idx)
      : r.enabled !== false;
    if (active) {
      routeRules.push(...buildSingboxRouteRule(r, ctx));
      enabledRuleIdx++;
      pushAnchors(enabledRuleIdx);
    } else if (comments) {
      let blocks;
      try {
        blocks = buildSingboxRouteRule(r, ctx).map((item) =>
          JSON.stringify(item, null, 2),
        );
      } catch {
        const rawVal = String(r?.values || "").trim();
        blocks = rawVal ? [rawVal] : [];
      }
      for (const block of blocks) {
        addArrayComment(comments, "route.rules", routeRules.length, block);
      }
    }
  }

  const referencedRuleSetTags = new Set();
  const collectRuleSetTags = (ruleList) => {
    for (const rule of ruleList || []) {
      if (!rule || typeof rule !== "object") continue;
      if (typeof rule.rule_set === "string" && rule.rule_set) {
        referencedRuleSetTags.add(rule.rule_set);
      } else if (Array.isArray(rule.rule_set)) {
        for (const tag of rule.rule_set) {
          if (typeof tag === "string" && tag) referencedRuleSetTags.add(tag);
        }
      }
      if (Array.isArray(rule.rules)) collectRuleSetTags(rule.rules);
    }
  };
  collectRuleSetTags(routeRules);
  collectRuleSetTags(dnsRules);

  const baseRuleSets = base.route?.rule_set || [];
  const baseRuleSetByTag = new Map(baseRuleSets.map((x) => [x.tag, x]));
  const configuredSources = sources(c),
    sourceTags = new Set(configuredSources.map((f) => f.tag)),
    sets = [
      ...baseRuleSets.filter(
        (x) => !sourceTags.has(x.tag) && referencedRuleSetTags.has(x.tag),
      ),
      ...configuredSources.map((f) => {
        const old = baseRuleSetByTag.get(f.tag) || {};
        return {
          ...old,
          type: "remote",
          tag: f.tag,
          format: f.ext === "srs" ? "binary" : "source",
          url: f.url,
          http_client: {
            ...(old.http_client || {}),
            detour: outboundRef(
              old.http_client?.detour || c.ruleDownload || "PROXY",
            ),
          },
          update_interval: old.update_interval || "1d",
        };
      }),
    ];

  const out = base,
    gen = c.general || {},
    rt = c.route || {};
  out.log = {
    ...(base.log || {}),
    ...(gen.logDisabled ? { disabled: true } : {}),
    level: c.logLevel,
    ...(gen.logOutput ? { output: gen.logOutput } : {}),
    ...(gen.logTimestamp !== undefined
      ? { timestamp: Boolean(gen.logTimestamp) }
      : {}),
  };
  if (!gen.logDisabled) delete out.log.disabled;
  if (!gen.logOutput) delete out.log.output;

  out.dns = {
    ...(base.dns || {}),
    servers,
    rules: dnsRules,
    final: d.final,
    ...(d.strategy ? { strategy: d.strategy } : {}),
    ...(d.timeout ? { timeout: d.timeout } : {}),
    reverse_mapping: d.reverse,
    disable_cache: !d.cache,
    ...(d.disableExpire ? { disable_expire: true } : {}),
    ...(d.optimistic ? { optimistic: true } : {}),
    ...(optInt(d.cacheCapacity) !== undefined
      ? { cache_capacity: optInt(d.cacheCapacity) }
      : {}),
    ...(d.clientSubnet ? { client_subnet: d.clientSubnet } : {}),
  };
  if (!d.strategy) delete out.dns.strategy;
  if (!d.timeout) delete out.dns.timeout;
  if (!d.disableExpire) delete out.dns.disable_expire;
  if (!d.optimistic) delete out.dns.optimistic;
  if (!d.clientSubnet) delete out.dns.client_subnet;
  if (optInt(d.cacheCapacity) === undefined) delete out.dns.cache_capacity;

  if (gen.ntpEnabled) {
    out.ntp = {
      ...(base.ntp || {}),
      enabled: true,
      server: gen.ntpServer || "time.apple.com",
      server_port: optInt(gen.ntpPort) ?? 123,
      interval: gen.ntpInterval || "30m",
    };
    if (gen.ntpWriteToSystem) out.ntp.write_to_system = true;
    else delete out.ntp.write_to_system;
    if (gen.ntpDetour) out.ntp.detour = outboundRef(gen.ntpDetour);
    else delete out.ntp.detour;
    if (gen.ntpDomainResolver)
      out.ntp.domain_resolver = dnsRef(gen.ntpDomainResolver);
    else delete out.ntp.domain_resolver;
  } else delete out.ntp;

  if (gen.certStore) {
    out.certificate = { ...(base.certificate || {}), store: gen.certStore };
  } else delete out.certificate;

  // Outbounds
  const nativeByTag = new Map(nativeOutbounds.map((o) => [o.tag, o]));
  const builtGroups = [];
  for (const [idx, g] of allRawGroups.entries()) {
    const active = rawConfig ? isEntryEnabled(rawConfig, "groups", g, idx) : true;
    const baseObj = g.nativeObject || nativeByTag.get(g.nativeTag || g.name) || {};
    if (active) {
      builtGroups.push(buildSingboxOutbound(g, baseObj, ctx));
    } else if (comments) {
      let block;
      try {
        block = JSON.stringify(buildSingboxOutbound(g, baseObj, ctx), null, 2);
      } catch {
        const rawVal = String(g?.values || "").trim();
        block =
          rawVal ||
          JSON.stringify({ type: g?.type, tag: g?.name }, null, 2);
      }
      addArrayComment(comments, "outbounds", builtGroups.length, block);
    }
  }
  for (const original of nativeOutbounds) {
    if (managedTypes.has(original.type) || managedNativeTags.has(original.tag))
      continue;
    builtGroups.push(original);
  }
  const knownTags = new Set(builtGroups.map((o) => o.tag));
  for (const n of c.nodes) {
    const { _native, _subId, _subIds, ...item } = structuredClone(n);
    item.tag = item.tag || item.name;
    if (item.tag && !knownTags.has(item.tag)) {
      builtGroups.push(item);
      knownTags.add(item.tag);
    }
  }
  if (!builtGroups.some((o) => o.type === "direct")) {
    builtGroups.unshift({ type: "direct", tag: "DIRECT" });
    shiftArrayComments(comments, "outbounds", 1);
  }
  out.outbounds = builtGroups;

  // Inbounds
  const rawInbounds = rawConfig
    ? Array.isArray(rawConfig.inbounds)
      ? rawConfig.inbounds
      : migrateLegacySingboxInbounds(rawConfig.inbound || {})
    : Array.isArray(c.inbounds)
      ? c.inbounds
      : migrateLegacySingboxInbounds(i);
  const nextInbounds = [];
  for (const [idx, item] of rawInbounds.entries()) {
    const active = rawConfig
      ? isEntryEnabled(rawConfig, "inbounds", item, idx)
      : true;
    if (active) {
      nextInbounds.push(buildSingboxInbound(item));
    } else if (comments) {
      let block;
      try {
        block = JSON.stringify(buildSingboxInbound(item), null, 2);
      } catch {
        const rawVal = String(item?.values || "").trim();
        block =
          rawVal ||
          JSON.stringify({ type: item?.type, tag: item?.tag }, null, 2);
      }
      addArrayComment(comments, "inbounds", nextInbounds.length, block);
    }
  }
  out.inbounds = nextInbounds;

  out.route = {
    ...(base.route || {}),
    rules: routeRules,
    rule_set: sets,
    final: outboundRef(c.final),
    auto_detect_interface:
      rt.autoDetectInterface ?? base.route?.auto_detect_interface ?? true,
    default_domain_resolver:
      (rt.defaultDomainResolver ? dnsRef(rt.defaultDomainResolver) : null) ||
      d.servers.find((s) => s.type !== "fakeip")?.tag ||
      base.route?.default_domain_resolver,
  };
  if (rt.findProcess) out.route.find_process = true;
  else delete out.route.find_process;
  if (rt.overrideAndroidVpn) out.route.override_android_vpn = true;
  else delete out.route.override_android_vpn;
  if (rt.defaultInterface) out.route.default_interface = rt.defaultInterface;
  else delete out.route.default_interface;
  if (rt.defaultNetworkStrategy)
    out.route.default_network_strategy = rt.defaultNetworkStrategy;
  else delete out.route.default_network_strategy;

  const cacheEnabled = gen.cacheEnabled !== false;
  const cacheFile = {
    ...(base.experimental?.cache_file || {}),
    enabled: cacheEnabled,
  };
  if (cacheEnabled) {
    if (gen.cachePath) cacheFile.path = gen.cachePath;
    else delete cacheFile.path;
    if (gen.cacheId) cacheFile.cache_id = gen.cacheId;
    else delete cacheFile.cache_id;
    cacheFile.store_fakeip = Boolean(gen.storeFakeIp);
    cacheFile.store_dns = Boolean(gen.storeDns);
    if (gen.cacheBufferSize !== "" && gen.cacheBufferSize !== undefined) {
      const num = optInt(gen.cacheBufferSize);
      cacheFile.buffer_size =
        num !== undefined ? num : String(gen.cacheBufferSize).trim();
    } else delete cacheFile.buffer_size;
    if (gen.cacheFlushInterval)
      cacheFile.flush_interval = gen.cacheFlushInterval;
    else delete cacheFile.flush_interval;
  } else {
    delete cacheFile.path;
    delete cacheFile.cache_id;
    delete cacheFile.store_fakeip;
    delete cacheFile.store_dns;
    delete cacheFile.buffer_size;
    delete cacheFile.flush_interval;
  }

  out.experimental = {
    ...(base.experimental || {}),
    cache_file: cacheFile,
  };
  if (p.enabled) {
    const clashApi = {
      ...(out.experimental.clash_api || {}),
      external_controller: p.listen,
      secret: p.secret,
    };
    if (p.ui) clashApi.external_ui = p.ui;
    else delete clashApi.external_ui;
    if (p.url) clashApi.external_ui_download_url = p.url;
    else delete clashApi.external_ui_download_url;
    if (p.downloadDetour)
      clashApi.external_ui_download_detour = outboundRef(p.downloadDetour);
    else delete clashApi.external_ui_download_detour;
    if (p.defaultMode) clashApi.default_mode = p.defaultMode;
    else delete clashApi.default_mode;
    const corsOrigins = lines(p.corsOrigins);
    if (corsOrigins.length) clashApi.access_control_allow_origin = corsOrigins;
    else delete clashApi.access_control_allow_origin;
    if (p.corsPrivateNetwork)
      clashApi.access_control_allow_private_network = true;
    else delete clashApi.access_control_allow_private_network;
    out.experimental.clash_api = clashApi;
  } else delete out.experimental.clash_api;

  if (p.v2rayApiEnabled)
    out.experimental.v2ray_api = {
      listen: p.v2rayListen || "127.0.0.1:10085",
      stats: { enabled: p.v2rayStatsEnabled !== false },
    };
  else delete out.experimental.v2ray_api;
  return out;
}
