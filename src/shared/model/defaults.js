import { CLIENTS, SUBSCRIPTION_ALL_ID, templatesFor } from "./clients.js";

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ||
  "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const clone = (v) => JSON.parse(JSON.stringify(v));

export const lines = (v) =>
  String(v ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

export function reorder(items, from, to) {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length)
    return items;
  const [row] = items.splice(from, 1);
  items.splice(to, 0, row);
  return items;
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
  const ports = {
    mixed: 7891,
    socks: 1081,
    http: 8081,
    redir: 7892,
    tproxy: 7893,
    tunnel: 1053,
  };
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
        includeSubscriptions: [SUBSCRIPTION_ALL_ID],
        filter: "",
        excludeFilter: "",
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
      routing: { domainStrategy: "AsIs" },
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
        services:
          "HandlerService\nLoggerService\nStatsService\nRoutingService",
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
          action: "",
        });
      }
    }
    if (id === "realip" && key === "mihomo") c.dns.mode = "redir-host";
    if (id === "realip" && key === "singbox") c.general.storeFakeIp = false;
  }
  project.clients[key] = c;
  return c;
}
