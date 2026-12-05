import {
  BUILTIN_TEMPLATE_NAMES,
  defaultClient,
  newRule,
  uid,
} from "../shared/model.js";

function xrayDnsServer(overrides = {}) {
  return {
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

function xrayRule(name, type, values, policy = "DIRECT") {
  return {
    ...newRule(),
    name,
    type,
    values,
    policy,
  };
}

export function buildXraySimplePreset() {
  const config = defaultClient("xray");
  config.templateId = "simple";
  config.templateName = BUILTIN_TEMPLATE_NAMES.simple;
  config.final = "PROXY";
  config.routing.domainStrategy = "IPIfNonMatch";

  config.inbound = {
    ...config.inbound,
    socks: true,
    socksTag: "socks-in",
    socksListen: "127.0.0.1",
    socksPort: 10808,
    http: true,
    httpTag: "http-in",
    httpListen: "127.0.0.1",
    httpPort: 10809,
    tun: false,
    dnsInbound: false,
    sniffEnabled: true,
    sniffDestOverride: "http,tls,quic",
    sniffRouteOnly: true,
    sniffMetadataOnly: false,
  };

  config.dns = {
    ...config.dns,
    queryStrategy: "UseIP",
    fakeDnsEnabled: false,
    servers: [
      xrayDnsServer({
        address: "https://1.1.1.1/dns-query",
      }),
      xrayDnsServer({
        address: "https+local://223.5.5.5/dns-query",
        domains: "geosite:cn",
        expectIPs: "geoip:cn",
        skipFallback: true,
      }),
      xrayDnsServer({
        address: "localhost",
      }),
    ],
  };

  config.rules = [
    xrayRule("私有网络直连", "geosite", "private", "DIRECT"),
    xrayRule("局域网与私有 IP 直连", "geoip", "private", "DIRECT"),
    xrayRule("国内域名直连", "geosite", "cn", "DIRECT"),
    xrayRule("中国 IP 直连", "geoip", "cn", "DIRECT"),
  ];

  return config;
}

export function buildXrayTunPreset() {
  const config = defaultClient("xray");
  config.templateId = "client-tun";
  config.templateName = BUILTIN_TEMPLATE_NAMES["client-tun"];
  config.final = "PROXY";
  config.routing.domainStrategy = "IPIfNonMatch";

  config.inbound = {
    ...config.inbound,
    socks: true,
    socksTag: "socks-in",
    socksListen: "127.0.0.1",
    socksPort: 10808,
    http: true,
    httpTag: "http-in",
    httpListen: "127.0.0.1",
    httpPort: 10809,
    tun: true,
    tunTag: "tun-in",
    tunName: "xray0",
    tunDesc: "SubGraft Xray TUN",
    tunMtu: 1500,
    tunGateway: "172.19.0.1/30\nfdfe:dcba:9876::1/126",
    tunDns: "172.19.0.2",
    tunAutoSystemRoutingTable: "0.0.0.0/0\n::/0",
    tunAutoOutboundsInterface: "auto",
    tunAutoSystemDns: false,
    tunAutoSystemWfpBlockLeak: "dns",
    dnsInbound: false,
    sniffEnabled: true,
    sniffDestOverride: "fakedns+others",
    sniffRouteOnly: false,
    sniffMetadataOnly: false,
  };

  config.dns = {
    ...config.dns,
    queryStrategy: "UseIP",
    fakeDnsEnabled: true,
    fakeDnsPool4: "198.18.0.0/15",
    fakeDnsSize4: 65535,
    fakeDnsPool6: "fc00::/18",
    fakeDnsSize6: 65535,
    servers: [
      xrayDnsServer({
        address: "https://1.1.1.1/dns-query",
      }),
      xrayDnsServer({
        address: "https+local://223.5.5.5/dns-query",
        domains: "geosite:cn",
        expectIPs: "geoip:cn",
        skipFallback: true,
      }),
      xrayDnsServer({
        address: "8.8.8.8",
      }),
    ],
  };

  config.rules = [
    xrayRule(
      "TUN DNS 劫持",
      "custom",
      JSON.stringify(
        {
          inboundTag: ["tun-in"],
          port: 53,
          outboundTag: "dns-out",
        },
        null,
        2,
      ),
      "dns-out",
    ),
    xrayRule("广告与跟踪拦截", "geosite", "category-ads-all", "REJECT"),
    xrayRule("私有网络域名直连", "geosite", "private", "DIRECT"),
    xrayRule("私有网络 IP 直连", "geoip", "private", "DIRECT"),
    xrayRule("国内域名直连", "geosite", "cn", "DIRECT"),
    xrayRule("中国 IP 直连", "geoip", "cn", "DIRECT"),
  ];

  return config;
}
