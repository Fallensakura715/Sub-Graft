import {
  BUILTIN_TEMPLATE_NAMES,
  defaultClient,
  newRule,
  newXrayExtraInbound,
  newXrayFinalRule,
  newXrayInboundUser,
  uid,
} from "../shared/model.js";

function xrayServerBase(templateId, extraInbounds) {
  const config = defaultClient("xray");
  const dnsServerTemplate = config.dns.servers[0];

  config.inbound.socks = false;
  config.inbound.http = false;
  config.inbound.tun = false;
  config.inbound.dnsInbound = false;
  config.inbound.sniffEnabled = true;
  config.inbound.sniffDestOverride = "http,tls,quic";
  config.inbound.sniffRouteOnly = true;

  config.final = "DIRECT";
  config.routing.domainStrategy = "IPIfNonMatch";

  config.dns.fakeDnsEnabled = false;
  config.dns.queryStrategy = "UseIP";
  config.dns.servers = ["1.1.1.1", "8.8.8.8", "localhost"].map((address) => ({
    ...dnsServerTemplate,
    id: uid(),
    address,
  }));

  config.outbound.finalRules = [
    {
      ...newXrayFinalRule(),
      action: "block",
      network: "tcp",
      port: "25,465,587",
    },
  ];

  config.rules = [
    {
      ...newRule(),
      name: "禁止访问内网 / 私有 IP",
      type: "geoip",
      values: "private",
      policy: "REJECT",
    },
    {
      ...newRule(),
      name: "拦截 BitTorrent / BT 流量",
      type: "protocol",
      values: "bittorrent",
      policy: "REJECT",
    },
  ];

  config.extraInbounds = extraInbounds;
  config.templateId = templateId;
  config.templateName = BUILTIN_TEMPLATE_NAMES[templateId];
  return config;
}

export function buildXrayServerPresets() {
  const presets = new Map();

  presets.set(
    "server-reality",
    xrayServerBase("server-reality", [
      {
        ...newXrayExtraInbound("vless", 1),
        tag: "vless-reality-in",
        listen: "0.0.0.0",
        port: 443,
        sniffing: true,
        users: [
          {
            ...newXrayInboundUser("vless"),
            uuid: "",
            flow: "xtls-rprx-vision",
            email: "user@example.com",
            level: 0,
          },
        ],
        decryption: "none",
        transport: "raw",
        security: "reality",
        realityTarget: "www.microsoft.com:443",
        realityServerNames: "www.microsoft.com",
        realityPrivateKey: "",
        realityShortIds: "0123456789abcdef",
      },
    ]),
  );

  presets.set(
    "server-xhttp",
    xrayServerBase("server-xhttp", [
      {
        ...newXrayExtraInbound("vless", 1),
        tag: "vless-xhttp-in",
        listen: "0.0.0.0",
        port: 443,
        sniffing: true,
        users: [
          {
            ...newXrayInboundUser("vless"),
            uuid: "",
            flow: "",
            email: "user@example.com",
            level: 0,
          },
        ],
        decryption: "none",
        transport: "xhttp",
        xhttpPath: "/xhttp",
        xhttpMode: "auto",
        security: "reality",
        realityTarget: "www.microsoft.com:443",
        realityServerNames: "www.microsoft.com",
        realityPrivateKey: "",
        realityShortIds: "0123456789abcdef",
      },
    ]),
  );

  presets.set(
    "server-hysteria2",
    xrayServerBase("server-hysteria2", [
      {
        ...newXrayExtraInbound("hysteria", 1),
        tag: "hy2-in",
        listen: "0.0.0.0",
        port: 443,
        sniffing: true,
        users: [
          {
            ...newXrayInboundUser("hysteria"),
            auth: "",
            email: "user@example.com",
            level: 0,
          },
        ],
        transport: "hysteria",
        udpIdleTimeout: 60,
        masqueradeType: "proxy",
        masqueradeUrl: "https://www.bing.com",
        masqueradeRewriteHost: true,
        masqueradeInsecure: false,
        security: "tls",
        tlsCertFile: "/etc/xray/cert.pem",
        tlsKeyFile: "/etc/xray/key.pem",
        tlsAlpn: "h3",
        tlsMinVersion: "1.3",
      },
    ]),
  );

  presets.set(
    "server-ss2022",
    xrayServerBase("server-ss2022", [
      {
        ...newXrayExtraInbound("shadowsocks", 1),
        tag: "ss2022-in",
        listen: "0.0.0.0",
        port: 8388,
        sniffing: true,
        network: "tcp,udp",
        method: "2022-blake3-aes-128-gcm",
        password: "",
        email: "user@example.com",
        transport: "raw",
        security: "none",
      },
    ]),
  );

  return presets;
}
