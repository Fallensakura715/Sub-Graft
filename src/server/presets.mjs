import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  CLIENTS, SUBSCRIPTION_ALL_ID, defaultClient, newRule, newSingboxInbound, uid,
} from "../shared/model.js";
import { extractSingboxDialerFields, parseDurationSeconds } from "./compiler/shared.mjs";

const singboxDefault = JSON.parse(await readFile(new URL("../../public/defaults/singbox-1.15.json", import.meta.url), "utf8"));
const tagAlias = (tag) =>
  tag === "🟢 DIRECT" ? "DIRECT" : tag === "🔴 REJECT" ? "REJECT" : tag;
const routeType = (rule) =>
  [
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
  ].find((k) => rule[k] !== undefined);
const listValue = (v) =>
  Array.isArray(v) ? v.join("\n") : typeof v === "string" ? v : "";
function ruleSources(base, routeRule, client) {
  const tags = Array.isArray(routeRule.rule_set)
    ? routeRule.rule_set
    : routeRule.rule_set
      ? [routeRule.rule_set]
      : [];
  return tags.map((tag) => {
    const source = base.route.rule_set.find((s) => s.tag === tag);
    if (!source)
      return {
        tag,
        name: tag,
        path: tag,
        ext:
          client === "singbox" ? "srs" : client === "mihomo" ? "mrs" : "list",
        url:
          "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/" +
          encodeURIComponent(tag) +
          ".mrs",
        behavior: "domain",
      };
    let url = source.url,
      ext = path.extname(new URL(url).pathname).slice(1),
      sourcePath = new URL(url).pathname;
    if (
      client === "mihomo" &&
      ext === "srs" &&
      url.includes("MetaCubeX/meta-rules-dat/sing/")
    ) {
      url = url.replace("/sing/", "/meta/").replace(/\.srs$/i, ".mrs");
      sourcePath = new URL(url).pathname;
      ext = "mrs";
    }
    if (
      client === "mihomo" &&
      ext === "srs" &&
      url.includes("KaringX/karing-ruleset/")
    ) {
      url = url.replace(/\.srs$/i, ".list");
      sourcePath = new URL(url).pathname;
      ext = "list";
    }
    return {
      tag,
      name: tag,
      path: sourcePath.replace(/^\//, ""),
      ext,
      url,
      behavior: /geo\/geoip\//i.test(sourcePath) ? "ipcidr" : "domain",
    };
  });
}
function routingSingbox(client) {
  const base = structuredClone(singboxDefault);
  if (client === "singbox") {
    const c = defaultClient(client);
    const sourcePanel = base.experimental?.clash_api;
    if (sourcePanel) {
      c.panel = {
        ...c.panel,
        listen: sourcePanel.external_controller || c.panel.listen,
        ui: sourcePanel.external_ui || c.panel.ui,
        url: sourcePanel.external_ui_download_url || c.panel.url,
        downloadDetour: sourcePanel.external_ui_download_detour || "",
        defaultMode: sourcePanel.default_mode || "",
        corsOrigins: listValue(sourcePanel.access_control_allow_origin),
        corsPrivateNetwork: Boolean(
          sourcePanel.access_control_allow_private_network,
        ),
        secret: "",
      };
      sourcePanel.secret = "";
    }
    c.logLevel = base.log?.level || "info";
    c.general = {
      ...c.general,
      logDisabled: Boolean(base.log?.disabled),
      logOutput: base.log?.output || "",
      logTimestamp: base.log?.timestamp ?? true,
      cacheEnabled: base.experimental?.cache_file?.enabled ?? true,
      cachePath: base.experimental?.cache_file?.path || "",
      cacheId: base.experimental?.cache_file?.cache_id || "",
      storeDns: Boolean(base.experimental?.cache_file?.store_dns),
      storeFakeIp: Boolean(base.experimental?.cache_file?.store_fakeip),
      cacheBufferSize: base.experimental?.cache_file?.buffer_size ?? "",
      cacheFlushInterval: base.experimental?.cache_file?.flush_interval || "",
    };
    c.route = {
      ...c.route,
      autoDetectInterface: base.route?.auto_detect_interface ?? true,
      findProcess: Boolean(base.route?.find_process),
      overrideAndroidVpn: Boolean(base.route?.override_android_vpn),
      defaultDomainResolver:
        typeof base.route?.default_domain_resolver === "string"
          ? base.route.default_domain_resolver
          : "",
      defaultNetworkStrategy: base.route?.default_network_strategy || "",
      defaultInterface: base.route?.default_interface || "",
    };
    c.templateId = 'routing';
    c.templateName = "分流";
    c.nativeBase = base;
    const isVisualRouteRule = (rule) =>
      Boolean(rule.outbound) ||
      (rule.action === "reject" &&
        rule.type !== "logical" &&
        Boolean(rule.rule_set || routeType(rule) || rule.ip_is_private));
    c.nativeRouteAnchors = [];
    let routePosition = 0;
    for (const rule of base.route.rules) {
      if (isVisualRouteRule(rule)) routePosition++;
      else c.nativeRouteAnchors.push({ after: routePosition, rule });
    }
    c.groups = base.outbounds
      .filter((o) => ["selector", "urltest", "direct"].includes(o.type))
      .map((o) => {
        if (o.type === "direct") {
          return {
            id: uid(),
            name: o.tag,
            type: "direct",
            includeSubscriptions: [],
            filter: "",
            excludeFilter: "",
            members: [],
            ...extractSingboxDialerFields(o, tagAlias),
            nativeObject: o,
            nativeTag: o.tag,
          };
        }
        const members = (o.outbounds || [])
            .map(tagAlias)
            .filter((x) => x !== "REJECT"),
          hasAutoNodes = !members.length || members.includes("PROXY");
        return {
          id: uid(),
          name: o.tag,
          type: o.type === "selector" ? "select" : "url-test",
          includeSubscriptions: hasAutoNodes ? [SUBSCRIPTION_ALL_ID] : [],
          filter: "",
          excludeFilter: "",
          members: members.filter((x) => x !== "PROXY"),
          url: o.url || "https://www.gstatic.com/generate_204",
          interval: parseDurationSeconds(o.interval) ?? 300,
          defaultMember: o.default ? tagAlias(o.default) : "",
          tolerance: o.tolerance ?? "",
          idleTimeout: o.idle_timeout || "",
          interruptExistConnections: Boolean(o.interrupt_exist_connections),
          nativeObject: o,
          nativeTag: o.tag,
        };
      });
    c.final = base.route.final;
    c.ruleDownload = "🟣 Default";
    c.rules = base.route.rules
      .filter(isVisualRouteRule)
      .map((r) => {
        const type = routeType(r),
          sources = ruleSources(base, r, client),
          matcher = type ? r[type] : null;
        return {
          ...newRule(),
          enabled: true,
          type: sources.length ? "ruleset" : type || "native",
          values: type ? listValue(matcher) : "",
          sources,
          action: r.action || "",
          ...(r.action === "reject" && r.method ? { rejectMethod: r.method } : {}),
          ...(r.action === "reject" && r.no_drop ? { noDrop: true } : {}),
          policy: r.action === "reject" ? "REJECT" : tagAlias(r.outbound),
          nativeRule: r,
        };
      });
    c.dns = {
      ...c.dns,
      servers: base.dns.servers.map((s) => ({
        id: uid(),
        tag: s.tag,
        type: s.type,
        server: s.server || "",
        port: s.server_port || 53,
        path: s.path || "/dns-query",
        detour: s.detour || "",
        resolver: s.domain_resolver || "",
        inet4: s.inet4_range || "",
        inet6: s.inet6_range || "",
        predefined: s.predefined
          ? Object.entries(s.predefined)
              .map(([k, v]) => k + " = " + (Array.isArray(v) ? v.join(", ") : v))
              .join("\n")
          : "",
        hostsPath: s.path && s.type === "hosts" ? s.path : "",
        interfaceName: s.interface || "",
        native: s,
      })),
      rules: base.dns.rules.map((r) => {
        const type =
            (r.rule_set !== undefined && r.clash_mode !== undefined ? "rule_set" : routeType(r)) ||
            ["query_type", "rule_set", "clash_mode"].find(
              (k) => r[k] !== undefined,
            ) ||
            "native",
          value =
            r[type] ??
            r.domain ??
            r.domain_suffix ??
            r.rule_set ??
            r.clash_mode;
        return {
          id: uid(),
          type,
          values: listValue(value) || (type === "native" ? "原生规则" : ""),
          server: r.server || base.dns.final,
          action: r.action || "",
          ...(r.method ? { rejectMethod: r.method } : {}),
          ...(r.no_drop ? { noDrop: true } : {}),
          ...(r.rcode ? { rcode: r.rcode } : {}),
          ...(r.answer ? { answer: listValue(r.answer) } : {}),
          disableCache: Boolean(r.disable_cache),
          disableOptimisticCache: Boolean(r.disable_optimistic_cache),
          rewriteTtl: r.rewrite_ttl ?? "",
          clientSubnet: r.client_subnet || "",
          nativeRule: r,
        };
      }),
      final: base.dns.final,
      strategy: base.dns.strategy,
      timeout: base.dns.timeout || "",
      reverse: Boolean(base.dns.reverse_mapping),
      cache: !base.dns.disable_cache,
      disableExpire: Boolean(base.dns.disable_expire),
      optimistic: Boolean(base.dns.optimistic),
      cacheCapacity: base.dns.cache_capacity ?? "",
      clientSubnet: base.dns.client_subnet || "",
      dnsTab: "general",
      nativeObject: base.dns,
    };
    const mixed = base.inbounds.find((i) => i.type === "mixed"),
      tun = base.inbounds.find((i) => i.type === "tun");
    c.inbound = {
      ...c.inbound,
      mixed: !!mixed,
      listen: mixed?.listen || "127.0.0.1",
      port: mixed?.listen_port || 7890,
      username: "",
      password: "",
      setSystemProxy: Boolean(mixed?.set_system_proxy),
      tcpFastOpen: Boolean(mixed?.tcp_fast_open),
      tcpMultiPath: Boolean(mixed?.tcp_multi_path),
      udpFragment: Boolean(mixed?.udp_fragment),
      tun: !!tun,
      device: tun?.interface_name || "",
      address: (tun?.address || []).join("\n"),
      mtu: tun?.mtu || 1500,
      autoRoute: tun?.auto_route ?? true,
      strictRoute: tun?.strict_route ?? false,
      autoRedirect: Boolean(tun?.auto_redirect),
      dnsMode: tun?.dns_mode || "hijack",
      dnsAddress: listValue(tun?.dns_address),
      routeExclude: (tun?.route_exclude_address || []).join("\n"),
      routeAddress: (tun?.route_address || []).join("\n"),
      udpTimeout: tun?.udp_timeout || "",
      udpMapping: Boolean(tun?.udp_mapping),
      native: base.inbounds,
    };
    c.inbounds = (base.inbounds || []).map((inb, idx) => {
      const supported = ["mixed", "tun", "socks", "http", "direct", "redirect", "tproxy"];
      if (!supported.includes(inb.type)) {
        return {
          ...newSingboxInbound("custom", idx + 1),
          name: inb.tag || inb.type || "自定义入站",
          values: JSON.stringify(inb, null, 2),
        };
      }
      const item = {
        ...newSingboxInbound(inb.type, idx + 1),
        tag: inb.tag || inb.type + "-in",
        enabled: true,
        native: inb,
      };
      if (inb.type === "tun") {
        Object.assign(item, {
          device: inb.interface_name || "",
          address: (inb.address || []).join("\n"),
          mtu: inb.mtu || 1500,
          autoRoute: inb.auto_route ?? true,
          strictRoute: inb.strict_route ?? false,
          autoRedirect: Boolean(inb.auto_redirect),
          dnsMode: inb.dns_mode || "hijack",
          dnsAddress: listValue(inb.dns_address),
          routeExclude: (inb.route_exclude_address || []).join("\n"),
          routeAddress: (inb.route_address || []).join("\n"),
          udpTimeout: inb.udp_timeout || "",
          udpMapping: Boolean(inb.udp_mapping),
        });
      } else {
        Object.assign(item, {
          listen: inb.listen || "127.0.0.1",
          port: inb.listen_port ?? item.port,
          username: "",
          password: "",
          setSystemProxy: Boolean(inb.set_system_proxy),
          tcpFastOpen: Boolean(inb.tcp_fast_open),
          tcpMultiPath: Boolean(inb.tcp_multi_path),
          udpFragment: Boolean(inb.udp_fragment),
          network: inb.network || "",
          overrideAddress: inb.override_address || "",
          overridePort: inb.override_port ?? "",
          udpMapping: Boolean(inb.udp_mapping),
        });
      }
      return item;
    });
    return c;
  }
  const c = defaultClient("mihomo");
  c.templateId = 'routing';
  c.templateName = "分流";
  c.logLevel = base.log?.level || "info";
  c.nativeSource = "singbox";
  c.nodeWarnings = [
    "sing-box 默认规则已转换为 Mihomo；sing-box 专属 DNS 与路由字段保留在“高级配置”中，不会静默伪装成 Mihomo 字段。",
  ];
  const isMihomoVisualRule = (r) =>
    Boolean(r.outbound) ||
    (r.action === "reject" &&
      r.type !== "logical" &&
      Boolean(r.rule_set || routeType(r) || r.ip_is_private));
  c.groups = base.outbounds
    .filter((o) => ["selector", "urltest"].includes(o.type))
    .map((o) => ({
      id: uid(),
      name: o.tag,
      type: o.type === "selector" ? "select" : "url-test",
      includeSubscriptions: !o.outbounds?.length ? [SUBSCRIPTION_ALL_ID] : [],
      filter: "",
      excludeFilter: "",
      members: (o.outbounds || []).map(tagAlias),
      url: o.url || "https://www.gstatic.com/generate_204",
      interval: parseDurationSeconds(o.interval) ?? 300,
    }));
  if (!c.groups.some((g) => g.name === "⛔️ Ads")) {
    const fcmIdx = c.groups.findIndex((g) => g.name === "🔔 Google FCM");
    const adsGroup = {
      id: uid(),
      name: "⛔️ Ads",
      type: "select",
      includeSubscriptions: [],
      filter: "",
      excludeFilter: "",
      members: ["REJECT", "🟣 Default", "🔘 SELECT", "DIRECT"],
      url: "https://www.gstatic.com/generate_204",
      interval: 300,
    };
    c.groups.splice(fcmIdx >= 0 ? fcmIdx + 1 : c.groups.length, 0, adsGroup);
  }
  c.final = tagAlias(base.route.final);
  c.rules = base.route.rules
    .filter(isMihomoVisualRule)
    .map((r) => {
      const sources = ruleSources(base, r, "mihomo"),
        type = routeType(r);
      const policy =
        r.action === "reject"
          ? r.rule_set === "Category-Ads-All"
            ? "⛔️ Ads"
            : "REJECT"
          : tagAlias(r.outbound);
      if (sources.length)
        return {
          ...newRule(),
          type: "ruleset",
          sources,
          policy,
          nativeRule: r,
        };
      if (type)
        return {
          ...newRule(),
          type,
          values: listValue(r[type]),
          policy,
          nativeRule: r,
        };
      if (r.ip_is_private)
        return {
          ...newRule(),
          type: "ip_cidr",
          values: "10.0.0.0/8\n172.16.0.0/12\n192.168.0.0/16\nfc00::/7",
          policy,
          nativeRule: r,
        };
      return {
        ...newRule(),
        type: "native",
        values: "",
        policy,
        nativeRule: r,
      };
    });
  const serverTags = base.dns.servers,
    localDns =
      serverTags.find((s) => s.type === "https" && s.server === "223.5.5.5")
        ?.server || "223.5.5.5";
  const remoteDns =
    serverTags.find((s) => s.type === "tls" && s.server === "1.1.1.1")
      ?.server || "1.1.1.1";
  c.dns.enabled = true;
  c.dns.mode = "fake-ip";
  c.dns.fakeip =
    serverTags.find((s) => s.type === "fakeip")?.inet4_range || "198.18.0.1/16";
  c.dns.fakeip6 =
    serverTags.find((s) => s.type === "fakeip")?.inet6_range || "";
  c.dns.nameservers = "https://" + localDns + "/dns-query";
  c.dns.defaultNameservers = "223.5.5.5\n223.6.6.6";
  c.dns.proxyNameservers = "223.5.5.5";
  c.dns.fallback = "https://" + remoteDns + "/dns-query";
  const singboxDnsToMihomo = (tag) => {
    const s = serverTags.find((item) => item.tag === tag);
    if (!s || s.type === "fakeip") return "";
    if (s.type === "local") return "system";
    if (s.type === "https" || s.type === "h3") {
      const port = s.server_port && s.server_port !== 443 ? ":" + s.server_port : "";
      return "https://" + s.server + port + (s.path || "/dns-query");
    }
    if (s.type === "tls")
      return "tls://" + s.server + (s.server_port ? ":" + s.server_port : "");
    if (s.type === "quic")
      return "quic://" + s.server + (s.server_port ? ":" + s.server_port : "");
    if (s.type === "tcp")
      return "tcp://" + s.server + (s.server_port ? ":" + s.server_port : "");
    return s.server + (s.server_port && s.server_port !== 53 ? ":" + s.server_port : "");
  };
  c.dns.nativeRules = base.dns.rules;
  c.dns.policies = base.dns.rules
    .filter((r) => (r.domain || r.domain_suffix) && singboxDnsToMihomo(r.server))
    .map((r) => ({
      id: uid(),
      domains: [
        ...(r.domain || []),
        ...(r.domain_suffix || []).map((x) => "+." + x),
      ].join("\n"),
      servers: singboxDnsToMihomo(r.server),
    }));
  const mixed = base.inbounds.find((i) => i.type === "mixed"),
    tun = base.inbounds.find((i) => i.type === "tun");
  c.inbound.mixed = !!mixed;
  c.inbound.listen = mixed?.listen || "127.0.0.1";
  c.inbound.port = mixed?.listen_port || 7890;
  c.inbound.tun = !!tun;
  c.inbound.device = tun?.interface_name || "mihomo";
  c.inbound.mtu = tun?.mtu || 9000;
  c.inbound.autoRoute = tun?.auto_route ?? true;
  c.inbound.strictRoute = tun?.strict_route ?? false;
  c.inbound.routeExclude = (tun?.route_exclude_address || []).join("\n");
  return c;
}

function routingDefaults(client) {
  const config = defaultClient(client);
  const policy = client === "xray" ? "PROXY" : config.groups[0].name;
  config.rules = [
    { ...newRule(), name: "本地网络直连", type: "ip_cidr", values: "10.0.0.0/8\n172.16.0.0/12\n192.168.0.0/16", policy: "DIRECT" },
    { ...newRule(), name: "国内域名直连", type: "domain_suffix", values: "cn", policy: "DIRECT" },
    { ...newRule(), name: "中国 IP 直连", type: "geoip", values: "CN", policy: "DIRECT" },
  ];
  if (client === 'xray') {
    config.dns.fakeDnsEnabled = true;
    config.inbound.sniffDestOverride = 'fakedns+others';
    config.inbound.sniffRouteOnly = false;
    config.inbound.dnsInbound = true;
    config.rules.unshift({ ...newRule(), name: 'DNS 入站转发', type: 'inbound_tag', values: 'dns-in', policy: 'dns-out' });
  }
  config.final = policy;
  return config;
}

export function createPreset(client, mode) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error("不支持的客户端");
  if (!["routing", "simple"].includes(mode)) throw Error("模板类型无效");
  const config = mode === "simple"
    ? defaultClient(client)
    : ["mihomo", "singbox"].includes(client)
      ? routingSingbox(client)
      : routingDefaults(client);
  if (mode === "simple") config.rules = [];
  config.templateId = mode;
  config.templateName = mode === "routing" ? "分流" : "简洁默认";
  return config;
}
