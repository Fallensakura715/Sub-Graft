export const CLIENTS = {
  mihomo: { name: "Mihomo", ext: "yaml", mitm: false, ruleSetNames: true },
  singbox: { name: "sing-box", ext: "json", mitm: false, ruleSetNames: true },
  loon: { name: "Loon", ext: "conf", mitm: true },
  quantumultx: { name: "Quantumult X", ext: "conf", mitm: true, ruleSetNames: true },
  shadowrocket: { name: "Shadowrocket", ext: "conf", mitm: true },
  xray: { name: "Xray", ext: "json", mitm: false },
};
export const REPOS = [
  {
    id: "meta",
    label: "MetaCubeX · meta",
    owner: "MetaCubeX",
    repo: "meta-rules-dat",
    branch: "meta",
    prefix: "",
  },
  {
    id: "sing",
    label: "MetaCubeX · sing",
    owner: "MetaCubeX",
    repo: "meta-rules-dat",
    branch: "sing",
    prefix: "",
  },
  {
    id: "karing",
    label: "KaringX · ACL4SSR",
    owner: "KaringX",
    repo: "karing-ruleset",
    branch: "sing",
    prefix: "ACL4SSR/",
  },
  {
    id: "acl",
    label: "ACL4SSR · Ruleset",
    owner: "ACL4SSR",
    repo: "ACL4SSR",
    branch: "master",
    prefix: "Clash/Ruleset/",
  },
];
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ||
  "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const lines = (v) =>
  String(v ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
export const RULE_TYPES = {
  ruleset: "远程规则集",
  domain_suffix: "域名后缀",
  domain: "域名",
  domain_keyword: "域名关键词",
  domain_regex: "域名正则",
  geosite: "GeoSite 分类",
  ip_cidr: "IP CIDR",
  port: "端口",
  process_name: "进程名称",
  network: "网络类型",
  protocol: "协议",
  inbound_tag: "入站标签",
  clash_mode: "客户端模式",
  geoip: "GeoIP 国家代码",
  user_agent: "User-Agent",
  native: "原生规则",
  custom: "自定义配置",
};
const ruleFields = {
  ruleset: "RULE-SET",
  domain: "DOMAIN",
  domain_suffix: "DOMAIN-SUFFIX",
  domain_keyword: "DOMAIN-KEYWORD",
  domain_regex: "DOMAIN-REGEX",
  geosite: "GEOSITE",
  ip_cidr: "IP-CIDR",
  port: "DST-PORT",
  process_name: "PROCESS-NAME",
  network: "NETWORK",
  protocol: "PROTOCOL",
  inbound_tag: "IN-NAME",
  clash_mode: "MODE",
  geoip: "GEOIP",
  user_agent: "USER-AGENT",
  native: "native",
};
export function ruleTypeLabel(type, client) {
  if (type === "custom") return "自定义 " + CLIENTS[client].ext.toUpperCase();
  const qxFields = {
    domain: "host",
    domain_suffix: "host-suffix",
    domain_keyword: "host-keyword",
    ip_cidr: "ip-cidr / ip6-cidr",
    port: "dest-port",
    geoip: "geoip",
    user_agent: "user-agent",
    ruleset: "filter_remote",
  };
  const xrayFields = {
    domain: "full:",
    domain_suffix: "domain",
    domain_keyword: "keyword",
    domain_regex: "regexp:",
    geosite: "geosite:",
    geoip: "geoip:",
    ip_cidr: "ip",
    port: "port",
    network: "network",
    protocol: "protocol",
    inbound_tag: "inboundTag",
  };
  const field =
    client === "singbox"
      ? type === "ruleset"
        ? "rule_set"
        : type
      : client === "xray"
        ? xrayFields[type] || type
        : client === "quantumultx"
          ? qxFields[type] || ruleFields[type]
          : ruleFields[type];
  return (field || type) + "（" + (RULE_TYPES[type] || type) + "）";
}
export function ruleTypesFor(client) {
  if (client === "xray") {
    return [
      "domain_suffix",
      "domain",
      "domain_keyword",
      "domain_regex",
      "geosite",
      "geoip",
      "ip_cidr",
      "port",
      "network",
      "protocol",
      "inbound_tag",
    ].map((type) => [type, ruleTypeLabel(type, client)]);
  }
  const supported = [
    "ruleset",
    "domain_suffix",
    "domain",
    "domain_keyword",
    "ip_cidr",
    "port",
  ];
  if (["mihomo", "singbox"].includes(client)) {
    supported.push("domain_regex", "process_name", "network", "protocol");
  }
  if (client === "mihomo") supported.push("geosite");
  if (client === "singbox") supported.push("clash_mode");
  if (client !== "singbox") supported.push("geoip");
  if (["loon", "shadowrocket", "quantumultx"].includes(client))
    supported.push("user_agent");
  return supported.map((type) => [type, ruleTypeLabel(type, client)]);
}
export const newRule = () => ({
  id: uid(),
  name: "",
  enabled: true,
  type: "domain_suffix",
  values: "",
  sources: [],
  policy: "PROXY",
});
export const SINGBOX_INBOUND_TYPES = [
  ["mixed", "Mixed（HTTP + SOCKS）"],
  ["tun", "TUN 虚拟网卡"],
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["direct", "Direct 端口转发"],
  ["redirect", "Redirect（Linux）"],
  ["tproxy", "TProxy（Linux）"],
];
export const MIHOMO_LISTENER_TYPES = [
  ["mixed", "Mixed（HTTP + SOCKS）"],
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["redir", "Redir（Linux）"],
  ["tproxy", "TProxy（Linux）"],
  ["tunnel", "Tunnel 端口转发"],
];
export const XRAY_EXTRA_INBOUND_TYPES = [
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["tunnel", "Tunnel / 端口转发"],
];
export function newSingboxInbound(type = "mixed", index = 1) {
  const suffix = index > 1 ? "-" + index : "";
  if (type === "custom")
    return { id: uid(), type: "custom", enabled: true, name: "", values: "" };
  if (type === "tun")
    return {
      id: uid(),
      type: "tun",
      enabled: true,
      tag: "tun-in" + suffix,
      device: "",
      address: "172.18.0.1/30",
      mtu: 1500,
      autoRoute: true,
      strictRoute: true,
      autoRedirect: false,
      dnsMode: "hijack",
      dnsAddress: "",
      routeExclude: "",
      routeAddress: "",
      udpTimeout: "",
      udpMapping: false,
    };
  if (type === "socks")
    return {
      id: uid(),
      type: "socks",
      enabled: true,
      tag: "socks-in" + suffix,
      listen: "127.0.0.1",
      port: 1080 + (index > 1 ? index - 1 : 0),
      username: "",
      password: "",
      tcpFastOpen: false,
      udpFragment: false,
    };
  if (type === "http")
    return {
      id: uid(),
      type: "http",
      enabled: true,
      tag: "http-in" + suffix,
      listen: "127.0.0.1",
      port: 8080 + (index > 1 ? index - 1 : 0),
      username: "",
      password: "",
      setSystemProxy: false,
      tcpFastOpen: false,
    };
  if (type === "direct")
    return {
      id: uid(),
      type: "direct",
      enabled: true,
      tag: "direct-in" + suffix,
      listen: "127.0.0.1",
      port: 5353 + (index > 1 ? index - 1 : 0),
      network: "",
      overrideAddress: "",
      overridePort: "",
    };
  if (type === "redirect")
    return {
      id: uid(),
      type: "redirect",
      enabled: true,
      tag: "redirect-in" + suffix,
      listen: "127.0.0.1",
      port: 7892 + (index > 1 ? index - 1 : 0),
    };
  if (type === "tproxy")
    return {
      id: uid(),
      type: "tproxy",
      enabled: true,
      tag: "tproxy-in" + suffix,
      listen: "::",
      port: 7893 + (index > 1 ? index - 1 : 0),
      network: "",
      udpMapping: false,
    };
  return {
    id: uid(),
    type: "mixed",
    enabled: true,
    tag: "mixed-in" + suffix,
    listen: "127.0.0.1",
    port: 7890 + (index > 1 ? index - 1 : 0),
    username: "",
    password: "",
    setSystemProxy: false,
    tcpFastOpen: false,
    tcpMultiPath: false,
    udpFragment: false,
  };
}
export function migrateLegacySingboxInbounds(legacy = {}) {
  return [
    {
      ...newSingboxInbound("mixed", 1),
      enabled: legacy.mixed !== false,
      listen: legacy.listen || "127.0.0.1",
      port: legacy.port ?? 7890,
      username: legacy.username || "",
      password: legacy.password || "",
      setSystemProxy: Boolean(legacy.setSystemProxy),
      tcpFastOpen: Boolean(legacy.tcpFastOpen),
      tcpMultiPath: Boolean(legacy.tcpMultiPath),
      udpFragment: Boolean(legacy.udpFragment),
    },
    {
      ...newSingboxInbound("tun", 1),
      enabled: Boolean(legacy.tun),
      device: legacy.device || "",
      address: legacy.address || "172.18.0.1/30",
      mtu: legacy.mtu ?? 1500,
      autoRoute: legacy.autoRoute !== false,
      strictRoute: Boolean(legacy.strictRoute),
      autoRedirect: Boolean(legacy.autoRedirect),
      dnsMode: legacy.dnsMode || "hijack",
      dnsAddress: legacy.dnsAddress || "",
      routeExclude: legacy.routeExclude || "",
      routeAddress: legacy.routeAddress || "",
      udpTimeout: legacy.udpTimeout || "",
      udpMapping: Boolean(legacy.udpMapping),
    },
  ];
}
export function newMihomoListener(type = "mixed", index = 1) {
  if (type === "custom")
    return { id: uid(), type: "custom", enabled: true, name: "", values: "" };
  const ports = { mixed: 7891, socks: 1081, http: 8081, redir: 7892, tproxy: 7893, tunnel: 1053 };
  return {
    id: uid(),
    type,
    enabled: true,
    name: type + "-in-" + index,
    listen: "127.0.0.1",
    port: (ports[type] || 7891) + (index > 1 ? index - 1 : 0),
    udp: true,
    proxy: "",
    rule: "",
    username: "",
    password: "",
    target: "",
    network: "tcp,udp",
  };
}
export function newXrayExtraInbound(type = "socks", index = 1) {
  if (type === "custom")
    return { id: uid(), type: "custom", enabled: true, name: "", values: "" };
  const ports = { socks: 10818, http: 10819, tunnel: 1054 };
  return {
    id: uid(),
    type,
    enabled: true,
    tag: type + "-in-" + index,
    listen: "127.0.0.1",
    port: (ports[type] || 10818) + (index > 1 ? index - 1 : 0),
    auth: "noauth",
    username: "",
    password: "",
    udp: true,
    allowTransparent: false,
    address: "1.1.1.1",
    targetPort: 53,
    network: "tcp,udp",
    followRedirect: false,
  };
}
export const entryStateKey = (kind, item, index = 0) =>
  kind + ":" + (typeof item === "object" ? item.id ?? item.tag ?? index : item || index);
export const isEntryEnabled = (config, kind, item, index = 0) =>
  item?.enabled !== false && config.entryEnabled?.[entryStateKey(kind, item, index)] !== false;
const mitmEntrySections = (item) =>
  [...String(item.values || "").matchAll(/^\s*\[([^\]]+)\]\s*$/gm)]
    .map((match) => match[1].trim().toLowerCase().replace(/\s+/g, " "));
export function activeClientConfig(config) {
  const c = clone(config), active = (kind) => (item, index) => isEntryEnabled(c, kind, item, index);
  const disabledRuleSources = c.rules.filter((item, index) => !active("rules")(item, index))
    .flatMap(rule => rule.sources || []).map(fileTag);
  c.rules = c.rules.filter(active("rules"));
  c.groups = c.groups.filter(active("groups"));
  if (Array.isArray(c.balancers)) c.balancers = c.balancers.filter(active("balancers"));
  if (Array.isArray(c.inbounds)) c.inbounds = c.inbounds.filter(active("inbounds"));
  if (Array.isArray(c.listeners)) c.listeners = c.listeners.filter(active("listeners"));
  if (Array.isArray(c.extraInbounds)) c.extraInbounds = c.extraInbounds.filter(active("extraInbounds"));
  for (const kind of ["servers", "rules", "policies"])
    if (Array.isArray(c.dns?.[kind])) c.dns[kind] = c.dns[kind].filter(active("dns." + kind));
  for (const key of Object.keys(c.nativeExtensionEntries || {}))
    c.nativeExtensionEntries[key] = c.nativeExtensionEntries[key].filter(active("extensions:" + key));
  for (const path of ["dns.servers", "dns.nameservers", "dns.defaultNameservers", "dns.proxyNameservers", "dns.directNameservers", "dns.fallback"]) {
    const key = path.slice(4);
    if (typeof c.dns?.[key] === "string") {
      const value = c.dns[key], separator = /,\s/.test(value) ? ", " : "\n";
      c.dns[key] = lines(value).filter(active("dns.textServers:" + path)).join(separator);
    }
  }
  for (const path of ["https", "rewrite", "script"])
    if (!isEntryEnabled(c, "mitm.entries", path)) {
      if (path === "https") { if (c.mitm) { c.mitm.enabled = false; c.mitm.hostname = ""; c.mitm.p12 = ""; c.mitm.passphrase = ""; } }
      else if (c.mitm) { c.mitm[path] = ""; if (path === "rewrite") c.mitm.rewriteLocal = ""; }
      if (c.nativeExtensionEntries?.mitm)
        c.nativeExtensionEntries.mitm = c.nativeExtensionEntries.mitm.filter(item => {
          const sections = mitmEntrySections(item);
          return !(path === "rewrite"
            ? sections.some(section => ["rewrite", "url rewrite", "rewrite_local", "rewrite_remote"].includes(section))
            : sections.includes("script"));
        });
    }
  if (c.mitm) c.mitm.hostname = lines(c.mitm.hostname).filter((item, index) => isEntryEnabled(c, "mitm.hostnames", item, index)).join("\n");
  for (const [entry, key] of [["tun", "tun"], ["mixed", "mixed"], ["socks", "socks"], ["http", "http"], ["dns", "dnsInbound"]])
    if (c.inbound && key in c.inbound && !isEntryEnabled(c, "inbound.entries", entry)) c.inbound[key] = false;
  if (c.nativeBase?.route?.rule_set) {
    const retainedSources = new Set(c.rules.flatMap(rule => (rule.sources || []).map(fileTag)));
    const retainedDnsTags = new Set((c.dns.rules || []).flatMap(rule => rule.type === "rule_set" ? lines(rule.values) : rule.nativeRule?.rule_set || []));
    c.nativeBase.route.rule_set = c.nativeBase.route.rule_set.filter(source =>
      !disabledRuleSources.includes(source.tag) || retainedSources.has(source.tag) || retainedDnsTags.has(source.tag));
  }
  return c;
}
export function prepareMitmEntries(config, client) {
  if (!CLIENTS[client]?.mitm) return config;
  config.mitm = { ...config.mitm };
  const entries = [];
  if (client === "quantumultx" && config.nativeIni) {
    let section = "";
    config.nativeIni = config.nativeIni.split(/\r?\n/).filter(raw => {
      const title = raw.trim().match(/^\[([^\]]+)\]$/);
      if (title) section = title[1].toLowerCase();
      if (section !== "rewrite_remote") return true;
      if (!title && raw.trim() && !/^\s*[#;]/.test(raw)) {
        const name = raw.match(/(?:^|,)\s*tag\s*=\s*([^,]+)/i)?.[1]?.trim() || "";
        entries.push({ id: uid(), name, values: "[rewrite_remote]\n" + raw });
      }
      return false;
    }).join("\n");
  }
  for (const [key, section] of [["rewrite", client === "quantumultx" ? "rewrite_local" : client === "loon" ? "Rewrite" : "URL Rewrite"], ["script", "Script"]]) {
    const text = String(config.mitm?.[key] || "");
    for (const raw of text.split(/\r?\n/).filter(line => line.trim() && !/^\s*[#;]/.test(line)))
      entries.push({ id: uid(), name: "", values: "[" + section + "]\n" + raw });
    if (config.mitm) config.mitm[key] = "";
  }
  config.nativeExtensionEntries ??= {};
  config.nativeExtensionEntries.mitm = [...entries, ...(config.nativeExtensionEntries.mitm || [])];
  return config;
}
export function defaultClient(id) {
  const base = {
    templateId: null,
    templateName: "尚未选择模板",
    rules: [],
    entryEnabled: {},
    groups: [
      {
        id: uid(),
        name: "PROXY",
        type: "select",
        includeNodes: true,
        members: ["DIRECT"],
        url: "https://www.gstatic.com/generate_204",
        interval: 300,
      },
    ],
    final: "PROXY",
    logLevel: "info",
    ipv6: false,
    advanced: "",
    nativeExtensions: {
      dns: "",
      rules: "",
      groups: "",
      inbounds: "",
      panel: "",
      mitm: "",
      general: "",
    },
    nativeExtensionEntries: {
      dns: [],
      rules: [],
      groups: [],
      inbounds: [],
      panel: [],
      mitm: [],
      general: [],
    },
    nodes: [],
    nodeWarnings: [],
    dnsTab: "general",
    mitmTab: "rewrite",
  };
  if (id === "xray")
    return {
      ...base,
      templateId: "realip",
      templateName: "RealIP · Xray 客户端",
      backendDefault: false,
      logLevel: "warning",
      groups: [],
      balancers: [],
      final: "PROXY",
      rules: [
        {
          ...newRule(),
          name: "私有 IP 直连",
          type: "geoip",
          values: "private",
          policy: "DIRECT",
        },
      ],
      routing: {
        domainStrategy: "AsIs",
      },
      general: {
        logAccess: "",
        logError: "",
        dnsLog: false,
        maskAddress: "",
        policyHandshake: 4,
        policyConnIdle: 300,
        policyUplinkOnly: 2,
        policyDownlinkOnly: 5,
        policyBufferSize: "",
        observatoryEnabled: false,
        observatoryMode: "observatory",
        observatorySubjectSelector: "",
        observatoryProbeUrl: "https://www.gstatic.com/generate_204",
        observatoryProbeInterval: "1m",
        observatoryConcurrency: false,
        burstSamplingCount: 3,
        burstTimeout: "5s",
      },
      dns: {
        queryStrategy: "UseIP",
        tag: "",
        clientIp: "",
        disableCache: false,
        disableFallback: false,
        disableFallbackIfMatch: false,
        useSystemHosts: false,
        enableParallelQuery: false,
        serveStale: false,
        serveExpiredTTL: "",
        fakeDnsEnabled: false,
        fakeDnsPool4: "198.18.0.0/15",
        fakeDnsSize4: 65535,
        fakeDnsPool6: "fc00::/18",
        fakeDnsSize6: 65535,
        hosts: "",
        servers: [
          {
            id: uid(),
            address: "1.1.1.1",
            port: "",
            queryStrategy: "",
            domains: "",
            expectIPs: "",
            skipFallback: false,
            finalQuery: false,
          },
          {
            id: uid(),
            address: "localhost",
            port: "",
            queryStrategy: "",
            domains: "",
            expectIPs: "",
            skipFallback: false,
            finalQuery: false,
          },
        ],
      },
      inbound: {
        socks: true,
        socksTag: "socks-in",
        socksListen: "127.0.0.1",
        socksPort: 10808,
        socksAuth: "noauth",
        socksUsername: "",
        socksPassword: "",
        socksUdp: true,
        http: true,
        httpTag: "http-in",
        httpListen: "127.0.0.1",
        httpPort: 10809,
        httpAllowTransparent: false,
        httpUsername: "",
        httpPassword: "",
        tun: false,
        tunTag: "tun-in",
        tunName: "xray0",
        tunMtu: 1500,
        tunGateway: "",
        tunDns: "",
        tunAutoOutboundsInterface: "",
        tunAutoSystemDns: false,
        dnsInbound: false,
        dnsTag: "dns-in",
        dnsListen: "127.0.0.1",
        dnsPort: 1053,
        dnsAddress: "1.1.1.1",
        dnsTargetPort: 53,
        dnsNetwork: "tcp,udp",
        sniffEnabled: true,
        sniffDestOverride: "http,tls,quic",
        sniffRouteOnly: true,
        sniffMetadataOnly: false,
        sniffDomainsExcluded: "",
      },
      extraInbounds: [],
      outbound: {
        directDomainStrategy: "AsIs",
        fragmentEnabled: false,
        fragmentPackets: "tlshello",
        fragmentLength: "100-200",
        fragmentInterval: "10-20",
        rejectResponse: "none",
        muxEnabled: false,
        muxConcurrency: 8,
        xudpConcurrency: 16,
        xudpProxyUDP443: "reject",
      },
      panel: {
        enabled: false,
        apiTag: "api",
        listen: "127.0.0.1:10085",
        services: "HandlerService\nLoggerService\nStatsService\nRoutingService",
        statsEnabled: false,
        statsInboundUplink: false,
        statsInboundDownlink: false,
        statsOutboundUplink: false,
        statsOutboundDownlink: false,
        metricsEnabled: false,
        metricsTag: "metrics",
        metricsListen: "127.0.0.1:11111",
      },
    };
  if (id === "mihomo")
    return {
      ...base,
      general: {
        mode: "rule",
        findProcessMode: "strict",
        unifiedDelay: true,
        tcpConcurrent: false,
        globalClientFingerprint: "",
        globalUa: "",
        interfaceName: "",
        routingMark: "",
        keepAliveIdle: "",
        keepAliveInterval: "",
        disableKeepAlive: false,
        etagSupport: true,
        storeSelected: true,
        storeFakeIp: true,
        geodataMode: false,
        geodataLoader: "standard",
        geositeMatcher: "succinct",
        geoAutoUpdate: false,
        geoUpdateInterval: 24,
        geoxGeoip: "",
        geoxGeosite: "",
        geoxMmdb: "",
        geoxAsn: "",
        snifferEnable: false,
        snifferParsePureIp: true,
        snifferOverrideDestination: false,
        snifferForceDnsMapping: true,
        snifferHttpPorts: "80, 8080-8880",
        snifferTlsPorts: "443, 8443",
        snifferQuicPorts: "443, 8443",
        snifferForceDomain: "",
        snifferSkipDomain: "",
        ntpEnable: false,
        ntpServer: "time.apple.com",
        ntpPort: 123,
        ntpInterval: 30,
        ntpWriteToSystem: false,
        ntpDialerProxy: "",
      },
      dns: {
        enabled: true,
        listen: "127.0.0.1:1053",
        mode: "redir-host",
        ipv6: false,
        preferH3: false,
        useHosts: true,
        useSystemHosts: true,
        fakeip: "198.18.0.1/16",
        fakeip6: "",
        fakeFilter: "*.lan\nlocalhost.ptlogin2.qq.com",
        fakeFilterMode: "blacklist",
        fakeIpTtl: "",
        cacheAlgorithm: "lru",
        nameservers: "https://1.1.1.1/dns-query",
        defaultNameservers: "223.5.5.5\n1.1.1.1",
        proxyNameservers: "223.5.5.5",
        directNameservers: "",
        directNameserverFollowPolicy: false,
        fallback: "",
        fallbackGeoip: true,
        fallbackGeoipCode: "CN",
        fallbackGeosite: "",
        fallbackIpcidr: "",
        fallbackDomain: "",
        respectRules: false,
        policies: [],
        hosts: "",
      },
      inbound: {
        mixed: true,
        listen: "127.0.0.1",
        port: 7890,
        httpPort: "",
        socksPort: "",
        redirPort: "",
        tproxyPort: "",
        allowLan: false,
        inboundTfo: false,
        inboundMptcp: false,
        lanAllowedIps: "",
        lanDisallowedIps: "",
        skipAuthPrefixes: "",
        username: "",
        password: "",
        tun: false,
        stack: "mixed",
        device: "utun",
        mtu: 1500,
        inet4Address: "",
        inet6Address: "",
        autoRoute: true,
        strictRoute: true,
        autoDetectInterface: true,
        autoRedirect: false,
        dnsHijack: "any:53",
        endpointIndependentNat: false,
        gso: false,
        routeAddress: "",
        routeExclude: "",
        udpTimeout: "",
      },
      listeners: [],
      panel: {
        enabled: false,
        listen: "127.0.0.1:9090",
        ui: "ui",
        uiName: "",
        url: "",
        secret: "",
        tlsListen: "",
        unix: "",
        dohServer: "",
        corsOrigins: "",
        corsPrivateNetwork: false,
      },
    };
  if (id === "singbox")
    return {
      ...base,
      version: "1.15",
      ruleDownload: "PROXY",
      general: {
        logDisabled: false,
        logOutput: "",
        logTimestamp: true,
        cacheEnabled: true,
        cachePath: "",
        cacheId: "",
        storeDns: false,
        storeFakeIp: false,
        cacheBufferSize: "",
        cacheFlushInterval: "",
        certStore: "",
        ntpEnabled: false,
        ntpServer: "time.apple.com",
        ntpPort: 123,
        ntpInterval: "30m",
        ntpWriteToSystem: false,
        ntpDetour: "",
        ntpDomainResolver: "",
      },
      route: {
        autoDetectInterface: true,
        findProcess: false,
        overrideAndroidVpn: false,
        defaultDomainResolver: "",
        defaultNetworkStrategy: "",
        defaultInterface: "",
      },
      dns: {
        servers: [
          {
            id: uid(),
            tag: "dns-local",
            type: "udp",
            server: "223.5.5.5",
            port: 53,
            path: "/dns-query",
            detour: "",
            resolver: "",
            inet4: "198.18.0.0/15",
            inet6: "2001:2::/48",
            predefined: "",
            hostsPath: "",
            interfaceName: "",
          },
          {
            id: uid(),
            tag: "dns-remote",
            type: "https",
            server: "1.1.1.1",
            port: 443,
            path: "/dns-query",
            detour: "",
            resolver: "dns-local",
            inet4: "198.18.0.0/15",
            inet6: "2001:2::/48",
            predefined: "",
            hostsPath: "",
            interfaceName: "",
          },
        ],
        rules: [],
        final: "dns-remote",
        strategy: "prefer_ipv4",
        timeout: "",
        reverse: true,
        cache: true,
        disableExpire: false,
        optimistic: false,
        cacheCapacity: "",
        clientSubnet: "",
      },
      inbound: {
        mixed: true,
        listen: "127.0.0.1",
        port: 7890,
        username: "",
        password: "",
        setSystemProxy: false,
        tcpFastOpen: false,
        tcpMultiPath: false,
        udpFragment: false,
        tun: false,
        device: "",
        address: "172.18.0.1/30",
        mtu: 1500,
        autoRoute: true,
        strictRoute: true,
        autoRedirect: false,
        dnsMode: "hijack",
        dnsAddress: "",
        routeExclude: "",
        routeAddress: "",
        udpTimeout: "",
        udpMapping: false,
      },
      inbounds: [
        newSingboxInbound("mixed", 1),
        { ...newSingboxInbound("tun", 1), enabled: false },
      ],
      panel: {
        enabled: false,
        listen: "127.0.0.1:9090",
        ui: "ui",
        url: "",
        downloadDetour: "",
        defaultMode: "",
        secret: "",
        corsOrigins: "",
        corsPrivateNetwork: false,
        v2rayApiEnabled: false,
        v2rayListen: "127.0.0.1:10085",
        v2rayStatsEnabled: true,
      },
    };
  const mitm = {
    enabled: false,
    hostname: "",
    p12: "",
    passphrase: "",
    skipCertVerify: false,
    h2: false,
    rewrite: "",
    script: "",
  };
  if (id === "loon")
    return {
      ...base,
      general: {
        allowWifiAccess: false,
        wifiHttpPort: 7222,
        wifiSocksPort: 7221,
        allowUdpProxy: true,
        disableStun: false,
        enableDnsHijack: false,
        proxyTestUrl: "http://connectivitycheck.gstatic.com/generate_204",
        internetTestUrl: "http://connectivitycheck.gstatic.com/generate_204",
        testTimeout: 5,
        resourceParser: "",
        ssidTrigger: "",
        skipProxy: "",
        bypassTun: "",
        realIp: "",
      },
      dns: {
        ipMode: "v4-only",
        servers: "223.5.5.5, 1.1.1.1",
        doh: "https://1.1.1.1/dns-query",
        doq: "",
        hosts: "",
      },
      inbound: {},
      panel: {},
      mitm,
    };
  if (id === "quantumultx")
    return {
      ...base,
      general: {
        serverCheckUrl: "https://www.gstatic.com/generate_204",
        serverCheckTimeout: "",
        networkCheckUrl: "",
        geoLocationChecker: "",
        resourceParserUrl: "",
        profileImgUrl: "",
        serverCheckUserAgent: "",
        dohUserAgent: "",
        dnsRejectDomainBehavior: "loopback",
        udpPolicyNotSupportedBehavior: "",
        fallbackUdpPolicy: "",
        icmpAutoReply: false,
        runningModeTrigger: "",
        dnsExclusionList: "",
        excludedRoutes: "",
        udpWhitelist: "",
        udpDropList: "",
        ssidSuspendedList: "",
        enhancedCompatibilitySsidList: "",
      },
      dns: {
        servers: "223.5.5.5\n1.1.1.1",
        doh: "https://1.1.1.1/dns-query",
        doq: "",
        noSystem: false,
        noIpv6: true,
        preferDoh3: false,
        circumventIpv4: "",
        circumventIpv6: "",
        policies: "",
      },
      inbound: {},
      panel: {},
      mitm,
    };
  return {
    ...base,
    general: {
      preferIpv6: false,
      bypassSystem: true,
      icmpAutoReply: true,
      alwaysRejectUrlRewrite: false,
      useLocalHostItemForProxy: false,
      proxyTestUrl: "",
      internetTestUrl: "",
      testTimeout: "",
      resourceTimeout: "",
      autoUpdate: false,
      updateUrl: "",
      skipProxy: "",
      bypassTun: "",
      tunExcludedRoutes: "",
      tunIncludedRoutes: "",
      alwaysRealIp: "",
      dnsHijack: "",
      privateIpAnswer: "",
    },
    dns: {
      servers: "223.5.5.5, 1.1.1.1",
      fallback: "",
      dnsFallbackSystem: false,
      dnsDirectSystem: false,
      dnsDirectFallbackProxy: false,
      hosts: "",
    },
    inbound: {},
    panel: {},
    mitm,
  };
}
export function newProject() {
  return {
    schemaVersion: 1,
    name: "我的日常配置",
    client: "mihomo",
    uiOrder: Object.fromEntries(
      Object.keys(CLIENTS).map((id) => [
        id,
        {
          inboundEntries:
            id === "xray" ? ["socks", "http", "tun", "dns"] : ["mixed", "tun"],
          mitmEntries: ["https", "rewrite", "script"],
        },
      ]),
    ),
    clients: Object.fromEntries(
      Object.keys(CLIENTS).map((id) => [id, defaultClient(id)]),
    ),
    subscriptions: [],
    backend: "http://127.0.0.1:25500",
    publicBaseUrl: "",
    customTemplates: [],
    updatedAt: new Date().toISOString(),
  };
}
export function templatesFor(id) {
  if (id === "xray")
    return [
      {
        id: "realip",
        name: "RealIP · Xray 客户端",
        description: "本机 SOCKS 与 HTTP 入站，使用订阅节点出站与直连分流。",
        icon: "route",
        tags: ["SOCKS", "HTTP", "路由"],
      },
      {
        id: "fakeip",
        name: "FakeIP · Xray 客户端",
        description: "启用 Xray FakeDNS 虚拟 IP 池与本机 DNS 入站。",
        icon: "globe",
        tags: ["FakeDNS", "SOCKS", "HTTP"],
      },
    ];
  return [
    {
      id: "fakeip",
      name: "FakeIP 分流",
      description: ["mihomo", "singbox"].includes(id)
        ? "使用提供的 FakeIP DNS 与分流模板。"
        : "使用 Apple 客户端 DNS 规则优先分流；具体 FakeIP 能力由客户端实现。",
      icon: "globe",
      tags: ["DNS 分流", "策略组", "默认配置"],
    },
    {
      id: "realip",
      name: "RealIP 分流",
      description: ["mihomo", "singbox"].includes(id)
        ? "使用提供的 RealIP DNS 与分流模板。"
        : "保留真实 DNS 应答，按域名、规则集和策略组分流。",
      icon: "route",
      tags: ["DNS 分流", "策略组", "默认配置"],
    },
  ];
}
export function selectedTemplate(project) {
  const { client, clients, customTemplates } = project;
  const id = clients[client]?.templateId;
  return templatesFor(client).find((template) => template.id === id) ??
    customTemplates.find((template) => template.id === id && template.client === client);
}

export function applyTemplate(project, id) {
  const key = project.client,
    old = project.clients[key];
  const custom = project.customTemplates.find(
    (t) => t.id === id && t.client === key,
  );
  const t = templatesFor(key).find((t) => t.id === id);
  if (!custom && !t && id !== "custom") throw Error("找不到模板");
  const c = custom ? clone(custom.config) : defaultClient(key);
  c.nodes = old.nodes;
  c.nodeWarnings = old.nodeWarnings;
  c.templateId = id;
  c.templateName = custom?.name || t?.name || "自定义配置";
  if (key === "xray" && !custom) {
    if (id === "fakeip") {
      c.dns.fakeDnsEnabled = true;
      c.inbound.sniffDestOverride = "fakedns+others";
      c.inbound.sniffRouteOnly = false;
      c.inbound.dnsInbound = true;
      c.rules.unshift({
        ...newRule(),
        name: "DNS 入站转发",
        type: "inbound_tag",
        values: "dns-in",
        policy: "dns-out",
      });
    } else if (id === "custom") {
      c.rules = [];
    }
  }
  if (!custom && t && key !== "xray") {
    c.rules = [
      {
        ...newRule(),
        name: "本地网络直连",
        type: "ip_cidr",
        values: "10.0.0.0/8\n172.16.0.0/12\n192.168.0.0/16",
        policy: "DIRECT",
      },
    ];
    if (id === "fakeip") {
      if (key === "mihomo") c.dns.mode = "fake-ip";
      if (key === "singbox") {
        c.general.storeFakeIp = true;
        c.dns.servers.push({
          id: uid(),
          tag: "dns-fakeip",
          type: "fakeip",
          server: "",
          inet4: "198.18.0.0/15",
          inet6: "2001:2::/48",
        });
        c.dns.rules.push({
          id: uid(),
          type: "query_type",
          values: "A\nAAAA",
          server: "dns-fakeip",
          action: "route",
        });
      }
    }
    if (id === "realip" && key === "mihomo") c.dns.mode = "redir-host";
    if (id === "realip" && key === "singbox") c.general.storeFakeIp = false;
  }
  project.clients[key] = c;
  return c;
}
export function stripSecrets(project) {
  const p = clone(project);
  p.subscriptions = (p.subscriptions || []).map((s) => ({ ...s, url: "", nodesByClient: {} }));
  for (const c of Object.values(p.clients)) {
    c.nodes = [];
    c.nodeWarnings = [];
    c.advanced = "";
    c.sectionOverrides = {};
    if (c.nativeExtensions)
      for (const key of Object.keys(c.nativeExtensions))
        c.nativeExtensions[key] = "";
    for (const entries of Object.values(c.nativeExtensionEntries || {}))
      for (const entry of entries)
        if (/(?:["']?(?:token|secret|password|passphrase|p12|ca-p12|ca-passphrase)["']?\s*[:=])/i.test(entry.values)) entry.values = "";
    if (c.panel) c.panel.secret = "";
    if (c.inbound) {
      if ("password" in c.inbound) c.inbound.password = "";
      if ("username" in c.inbound) c.inbound.username = "";
      if ("socksPassword" in c.inbound) c.inbound.socksPassword = "";
      if ("socksUsername" in c.inbound) c.inbound.socksUsername = "";
      if ("httpPassword" in c.inbound) c.inbound.httpPassword = "";
      if ("httpUsername" in c.inbound) c.inbound.httpUsername = "";
    }
    for (const listKey of ["inbounds", "listeners", "extraInbounds"]) {
      if (!Array.isArray(c[listKey])) continue;
      for (const item of c[listKey]) {
        if (!item || typeof item !== "object") continue;
        if ("password" in item) item.password = "";
        if ("username" in item) item.username = "";
        if (item.native && typeof item.native === "object" && "users" in item.native)
          delete item.native.users;
        if (
          typeof item.values === "string" &&
          /(?:["']?(?:token|secret|password|passphrase|private[_-]?key|uuid|psk|users)["']?\s*[:=])/i.test(
            item.values,
          )
        )
          item.values = "";
      }
    }
    if (c.mitm) {
      c.mitm.p12 = "";
      c.mitm.passphrase = "";
    }
    if (typeof c.nativeIni === "string")
      c.nativeIni = c.nativeIni
        .replace(/^\[server_local\][\s\S]*?(?=^\[|\s*$)/gim, "[server_local]\n")
        .replace(
          /^\[server_remote\][\s\S]*?(?=^\[|\s*$)/gim,
          "[server_remote]\n",
        )
        .replace(/^\s*(?:p12|passphrase|password|token)\s*=.*$/gim, "");
  }
  for (const t of p.customTemplates || []) t.config = publicTemplate(t.config);
  return p;
}
export function publicTemplate(c) {
  return stripSecrets({ clients: { x: c }, subscriptions: [] }).clients.x;
}
export function compatible(file, client) {
  const ext = file.ext.toLowerCase();
  if (client === "mihomo")
    return ["mrs", "yaml", "yml", "list", "txt"].includes(ext);
  if (client === "singbox") return ["srs", "json"].includes(ext);
  return ext === "list";
}
export function reorder(items, from, to) {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length)
    return items;
  const [row] = items.splice(from, 1);
  items.splice(to, 0, row);
  return items;
}
export function fileTag(file) {
  if (file.tag) return file.tag;
  let h = 2166136261;
  for (const c of file.url) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return "rs_" + (h >>> 0).toString(36);
}
export function configuredRuleSources(config) {
  const files = new Map();
  for (const source of [
    ...(config.nativeBase?.route?.rule_set || []),
    ...(config.rules || []).flatMap((rule) => rule.sources || []),
  ]) {
    if (!source.url) continue;
    let pathname;
    try { pathname = new URL(source.url).pathname; } catch { continue; }
    const ext = source.ext || pathname.split(".").at(-1);
    files.set(source.url, {
      ...files.get(source.url),
      ...source,
      name: source.name || source.tag || pathname.split("/").at(-1),
      path: source.path || pathname.replace(/^\//, ""),
      ext,
    });
  }
  return [...files.values()];
}
export function inferBehavior(path) {
  if (/(^|\/)(geoip|ipcidr|ip)\//i.test(path)) return "ipcidr";
  if (/(^|\/)(geosite|domain)\//i.test(path)) return "domain";
  return "classical";
}
export function validateProject(p) {
  if (!p || p.schemaVersion !== 1 || !CLIENTS[p.client] || !p.clients)
    throw Error("不是有效的订阅工坊项目");
  const clean = newProject();
  clean.name = String(p.name || clean.name).slice(0, 120);
  clean.client = p.client;
  for (const id of Object.keys(CLIENTS)) {
    for (const [key, defaults] of Object.entries(clean.uiOrder[id])) {
      const saved = p.uiOrder?.[id]?.[key];
      clean.uiOrder[id][key] = Array.isArray(saved)
        ? [...new Set(saved.filter((item) => defaults.includes(item))), ...defaults.filter((item) => !saved.includes(item))]
        : [...defaults];
    }
  }
  clean.backend = String(p.backend || clean.backend);
  clean.publicBaseUrl = String(p.publicBaseUrl || "");
  if (p.preferences) {
    const backends = Array.isArray(p.preferences.backends) ? p.preferences.backends.filter(b => b && typeof b.name === "string" && typeof b.url === "string" && /^https?:\/\//.test(b.url)).map(b => ({ id: String(b.id || uid()), name: b.name.slice(0, 80), url: b.url })) : [];
    if (!backends.length) backends.push({ id: "local", name: "本地 SubConverter", url: "http://127.0.0.1:25500" });
    clean.preferences = { defaultClient: CLIENTS[p.preferences.defaultClient] ? p.preferences.defaultClient : "mihomo", defaultBackend: backends.some(b => b.url === p.preferences.defaultBackend) ? p.preferences.defaultBackend : backends[0].url, theme: ["system", "light", "dark"].includes(p.preferences.theme) ? p.preferences.theme : "system", backends };
  }
  clean.subscriptions = Array.isArray(p.subscriptions) ? p.subscriptions : [];
  clean.customTemplates = Array.isArray(p.customTemplates)
    ? p.customTemplates
    : [];
  for (const id of Object.keys(CLIENTS)) {
    const saved = p.clients[id];
    if (id === "xray" && saved === undefined) continue;
    if (
      !saved ||
      !Array.isArray(saved.rules) ||
      !Array.isArray(saved.groups)
    )
      throw Error("缺少客户端配置：" + id);
    const defaults = defaultClient(id);
    clean.clients[id] = {
      ...defaults,
      ...saved,
      ...(defaults.general ? { general: { ...defaults.general, ...(saved.general || {}) } } : {}),
      ...(defaults.dns ? { dns: { ...defaults.dns, ...(saved.dns || {}) } } : {}),
      ...(defaults.inbound ? { inbound: { ...defaults.inbound, ...(saved.inbound || {}) } } : {}),
      ...(defaults.panel ? { panel: { ...defaults.panel, ...(saved.panel || {}) } } : {}),
      ...(defaults.mitm ? { mitm: { ...defaults.mitm, ...(saved.mitm || {}) } } : {}),
      ...(defaults.route ? { route: { ...defaults.route, ...(saved.route || {}) } } : {}),
      ...(defaults.routing ? { routing: { ...defaults.routing, ...(saved.routing || {}) } } : {}),
      ...(defaults.outbound ? { outbound: { ...defaults.outbound, ...(saved.outbound || {}) } } : {}),
      ...(defaults.balancers ? { balancers: Array.isArray(saved.balancers) ? saved.balancers : [] } : {}),
      ...(id === "singbox"
        ? {
            inbounds: Array.isArray(saved.inbounds)
              ? saved.inbounds
                  .filter((item) => item && typeof item === "object")
                  .map((item, idx) => ({
                    ...newSingboxInbound(item.type || "mixed", idx + 1),
                    ...item,
                    id: String(item.id || uid()),
                  }))
              : migrateLegacySingboxInbounds(saved.inbound || defaults.inbound),
          }
        : {}),
      ...(id === "mihomo"
        ? {
            listeners: Array.isArray(saved.listeners)
              ? saved.listeners
                  .filter((item) => item && typeof item === "object")
                  .map((item, idx) => ({
                    ...newMihomoListener(item.type || "mixed", idx + 1),
                    ...item,
                    id: String(item.id || uid()),
                  }))
              : [],
          }
        : {}),
      ...(id === "xray"
        ? {
            extraInbounds: Array.isArray(saved.extraInbounds)
              ? saved.extraInbounds
                  .filter((item) => item && typeof item === "object")
                  .map((item, idx) => ({
                    ...newXrayExtraInbound(item.type || "socks", idx + 1),
                    ...item,
                    id: String(item.id || uid()),
                  }))
              : [],
          }
        : {}),
      nativeExtensions: {
        ...defaults.nativeExtensions,
        ...saved.nativeExtensions,
      },
      nativeExtensionEntries: Object.fromEntries(
        Object.keys(defaults.nativeExtensionEntries).map((key) => [
          key,
          Array.isArray(saved.nativeExtensionEntries?.[key])
            ? saved.nativeExtensionEntries[key].map((item) => ({
                id: String(item.id || uid()),
                name: String(item.name ?? ""),
                ...(item.remote === true ? { remote: true } : {}),
                values: String(item.values || ""),
              }))
            : [],
        ]),
      ),
      mitmTab: ["rewrite", "hostnames", "certificate"].includes(saved.mitmTab)
        ? saved.mitmTab
        : "rewrite",
      nodes: [],
    };
    for (const [key, values] of Object.entries(clean.clients[id].nativeExtensions)) {
      if (!String(values || "").trim()) continue;
      (clean.clients[id].nativeExtensionEntries[key] ??= []).unshift({ id: uid(), name: "", values: String(values) });
      clean.clients[id].nativeExtensions[key] = "";
    }
    prepareMitmEntries(clean.clients[id], id);
  }
  return clean;
}
