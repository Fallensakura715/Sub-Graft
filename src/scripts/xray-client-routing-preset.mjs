import {
  BUILTIN_TEMPLATE_NAMES,
  defaultClient,
  newRule,
  uid,
} from "../shared/model.js";

function dnsServer(template, overrides) {
  return {
    ...template,
    id: uid(),
    address: "",
    port: "",
    queryStrategy: "",
    domains: "",
    expectIPs: "",
    unexpectedIPs: "",
    timeoutMs: "",
    tag: "",
    clientIp: "",
    disableCache: false,
    serveStale: false,
    serveExpiredTTL: "",
    skipFallback: false,
    finalQuery: false,
    ...overrides,
  };
}

export function buildXrayRoutingPreset() {
  const config = defaultClient("xray");
  const serverTemplate = config.dns.servers[0];

  config.templateId = "routing";
  config.templateName = BUILTIN_TEMPLATE_NAMES.routing;

  config.routing.domainStrategy = "IPIfNonMatch";

  config.dns.queryStrategy = "UseIP";
  config.dns.disableFallbackIfMatch = true;
  config.dns.serveStale = true;
  config.dns.fakeDnsEnabled = true;
  config.dns.fakeDnsPool4 = "198.18.0.0/15";
  config.dns.fakeDnsSize4 = 65535;
  config.dns.fakeDnsPool6 = "fc00::/18";
  config.dns.fakeDnsSize6 = 65535;
  config.dns.servers = [
    dnsServer(serverTemplate, {
      address: "https+local://223.5.5.5/dns-query",
      domains: "geosite:cn\ngeosite:private",
      expectIPs: "geoip:cn\ngeoip:private",
      skipFallback: true,
    }),
    dnsServer(serverTemplate, {
      address: "https://1.1.1.1/dns-query",
      skipFallback: false,
    }),
    dnsServer(serverTemplate, {
      address: "8.8.8.8",
      skipFallback: false,
    }),
    dnsServer(serverTemplate, {
      address: "localhost",
      skipFallback: false,
    }),
  ];

  config.inbound.socks = true;
  config.inbound.socksTag = "socks-in";
  config.inbound.socksListen = "127.0.0.1";
  config.inbound.socksPort = 10808;
  config.inbound.http = true;
  config.inbound.httpTag = "http-in";
  config.inbound.httpListen = "127.0.0.1";
  config.inbound.httpPort = 10809;
  config.inbound.dnsInbound = true;
  config.inbound.dnsTag = "dns-in";
  config.inbound.dnsListen = "127.0.0.1";
  config.inbound.dnsPort = 1053;
  config.inbound.sniffEnabled = true;
  config.inbound.sniffDestOverride = "fakedns+others";
  config.inbound.sniffRouteOnly = false;

  config.outbound.rejectResponse = "none";
  config.outbound.directDomainStrategy = "AsIs";

  config.rules = [
    {
      ...newRule(),
      name: "DNS 入站转发",
      type: "inbound_tag",
      values: "dns-in",
      policy: "dns-out",
    },
    {
      ...newRule(),
      name: "广告与跟踪拦截",
      type: "geosite",
      values: "category-ads-all",
      policy: "REJECT",
    },
    {
      ...newRule(),
      name: "私有网络域名直连",
      type: "geosite",
      values: "private",
      policy: "DIRECT",
    },
    {
      ...newRule(),
      name: "局域网与私有 IP 直连",
      type: "geoip",
      values: "private",
      policy: "DIRECT",
    },
    {
      ...newRule(),
      name: "Apple / Microsoft 中国服务直连",
      type: "geosite",
      values: "apple-cn\ngoogle-cn\nmicrosoft@cn",
      policy: "DIRECT",
    },
    {
      ...newRule(),
      name: "国内域名直连",
      type: "geosite",
      values: "cn",
      policy: "DIRECT",
    },
    {
      ...newRule(),
      name: "中国 IP 直连",
      type: "geoip",
      values: "cn",
      policy: "DIRECT",
    },
    {
      ...newRule(),
      name: "海外常见服务代理",
      type: "geosite",
      values: "geolocation-!cn",
      policy: "PROXY",
    },
  ];

  config.final = "PROXY";

  return config;
}
