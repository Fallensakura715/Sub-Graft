import {
  array, boolean, choice, either, fields, integer, list, map, number,
  object, scalarList, string, variant,
} from "./types.js";

// Xray-core infra/conf and https://xtls.github.io/en/config/.
const ipStrategy = choice("UseIP", "UseIPv4", "UseIPv6");
const targetStrategy = choice("AsIs", "UseIP", "UseIPv4", "UseIPv6", "UseIPv4v6", "UseIPv6v4",
  "ForceIP", "ForceIPv4", "ForceIPv6", "ForceIPv4v6", "ForceIPv6v4");
const port = { type: "integer", minimum: 1, maximum: 65535 };
const portList = either(port, string);
const range = either(integer, string);
const credentials = object(fields(["user pass", string]));
const headers = map(scalarList);
const sockopt = object({
  ...fields(["mark tcpKeepAliveInterval tcpKeepAliveIdle tcpUserTimeout tcpWindowClamp tcpMaxSeg", integer],
    ["acceptProxyProtocol tcpMptcp v6only penetrate", boolean], ["interface dialerProxy tcpCongestion addressPortStrategy", string]),
  tcpFastOpen: either(boolean, integer),
  tproxy: choice("off", "redirect", "tproxy"),
  domainStrategy: targetStrategy,
  happyEyeballs: object({ prioritizeIPv6: boolean, tryDelayMs: integer, interleave: integer, maxConcurrentTry: integer }),
  trustedXForwardedFor: list,
  customSockopt: array(object(fields(["system network level opt value type", string]))),
});
const tls = object({
  ...fields(["serverName fingerprint minVersion maxVersion cipherSuites masterKeyLog echConfigList pinnedPeerCertSha256 verifyPeerCertByName", string],
    ["allowInsecure enableSessionResumption disableSystemRoot useSystemCA", boolean],
    ["alpn curvePreferences", scalarList]),
  echForceQuery: choice("none", "half", "full"),
  echSockopt: sockopt,
  certificates: array(object(fields(["certificateFile keyFile", string], ["certificate key", list],
    ["ocspStapling", integer], ["oneTimeLoading buildChain", boolean], ["usage", choice("encipherment", "verify", "issue")]))),
});
const reality = object(fields(["serverName fingerprint password publicKey shortId spiderX mldsa65Verify", string], ["show", boolean]));
const ws = object({ ...fields(["host path", string], ["acceptProxyProtocol", boolean], ["heartbeatPeriod", integer]), headers: map(string) });
const stream = variant("network", {
  address: string, port,
  security: choice("none", "tls", "reality"),
  tlsSettings: tls,
  realitySettings: reality,
  sockopt,
  finalmask: object({ tcp: array(object({ type: string, settings: {} })), udp: array(object({ type: string, settings: {} })), quicParams: object({ congestion: choice("bbr", "reno", "brutal") }) }),
}, {
  raw: { rawSettings: object({
    acceptProxyProtocol: boolean,
    header: variant("type", {}, { none: {}, http: { request: object({ version: string, method: string, path: list, headers }), response: object({ version: string, status: string, reason: string, headers }) } }),
  }) },
  ws: { wsSettings: ws },
  xhttp: { xhttpSettings: object({
    ...fields(["host path xPaddingKey xPaddingHeader xPaddingPlacement xPaddingMethod uplinkHTTPMethod sessionIDPlacement sessionIDKey sessionIDTable seqPlacement seqKey uplinkDataPlacement uplinkDataKey", string],
      ["noGRPCHeader noSSEHeader xPaddingObfsMode", boolean], ["scMaxBufferedPosts serverMaxHeaderBytes", integer],
      ["xPaddingBytes sessionIDLength uplinkChunkSize scMaxEachPostBytes scMinPostsIntervalMs scStreamUpServerSecs", range]),
    mode: choice("auto", "packet-up", "stream-up", "stream-one"), headers: map(string),
    xmux: object(fields(["maxConcurrency maxConnections cMaxReuseTimes hMaxRequestTimes hMaxReusableSecs", range], ["hKeepAlivePeriod", integer])),
    downloadSettings: object({ address: string, port, network: string, security: string, tlsSettings: tls, realitySettings: reality, xhttpSettings: object({ host: string, path: string, mode: string, headers }) }),
  }) },
  grpc: { grpcSettings: object({ serviceName: string, authority: string, multiMode: boolean, idle_timeout: integer, health_check_timeout: integer, permit_without_stream: boolean, initial_windows_size: integer, user_agent: string }) },
  httpupgrade: { httpupgradeSettings: ws },
  kcp: { kcpSettings: object(fields(["mtu tti uplinkCapacity downlinkCapacity cwndMultiplier maxSendingWindow", integer], ["seed", string])) },
  hysteria: { hysteriaSettings: object({ version: { const: 2 }, auth: string, udpIdleTimeout: integer }) },
  masque: { masqueSettings: object({ host: string, path: string, user: string, pass: string, headers: map(string),
    warp: object({ privateKey: string, publicKey: string, address: list }) }) },
});

const sniffing = object({
  enabled: boolean,
  destOverride: array(choice("http", "tls", "quic", "fakedns", "fakedns+others")),
  ...fields(["domainsExcluded ipsExcluded", list], ["metadataOnly routeOnly", boolean]),
});
const inbounds = array(variant("protocol", { tag: string, listen: string, port: portList, sniffing, streamSettings: stream }, {
  socks: { settings: object({ auth: choice("noauth", "password"), accounts: array(credentials), ip: string, udp: boolean, userLevel: integer }) },
  http: { settings: object({ accounts: array(credentials), allowTransparent: boolean, userLevel: integer }) },
  tun: { settings: object({ name: string, desc: string, mtu: integer, userLevel: integer, gateway: list, dns: list,
    autoSystemRoutingTable: list, autoOutboundsInterface: string, autoSystemDnsToGateway: boolean, autoSystemWfpBlockLeak: list }) },
  tunnel: { settings: object({ address: string, port, network: choice("tcp", "udp", "tcp,udp"), followRedirect: boolean, userLevel: integer,
    allowedNetwork: choice("tcp", "udp", "tcp,udp"), rewriteAddress: string, rewritePort: port, portMap: map(string) }) },
}));

const address = { address: string, port };
const vmess = { id: string, level: integer, security: choice("auto", "aes-128-gcm", "chacha20-poly1305", "none", "zero") };
const vless = { id: string, level: integer, encryption: string, flow: choice("", "xtls-rprx-vision", "xtls-rprx-vision-udp443") };
const remote = extra => object({ ...address, ...extra });
const remoteList = (key, extra) => object({ [key]: array(remote(extra)) });
const outbound = variant("protocol", {
  tag: string, sendThrough: string, targetStrategy, streamSettings: stream,
  proxySettings: object({ tag: string, transportLayer: boolean }),
  mux: object({ enabled: boolean, concurrency: integer, xudpConcurrency: integer, xudpProxyUDP443: choice("reject", "allow", "skip") }),
}, {
  vless: { settings: object({ ...address, ...vless, vnext: array(remote({ users: array(object(vless)) })) }) },
  vmess: { settings: object({ ...address, ...vmess, vnext: array(remote({ users: array(object(vmess)) })) }) },
  trojan: { settings: object({ ...address, password: string, level: integer, servers: array(remote({ password: string, level: integer, email: string })) }) },
  shadowsocks: { settings: object({ ...address, method: string, password: string, level: integer,
    servers: array(remote({ method: string, password: string, level: integer, email: string, uot: boolean, UoTVersion: integer })) }) },
  socks: { settings: remoteList("servers", { users: array(credentials) }) },
  http: { settings: remoteList("servers", { users: array(credentials) }) },
  hysteria: { settings: object({ ...address, version: { const: 2 } }) },
  wireguard: { settings: object({ secretKey: string, address: list, mtu: integer, workers: integer, domainStrategy: targetStrategy, reserved: array(integer),
    peers: array(object({ publicKey: string, preSharedKey: string, endpoint: string, keepAlive: integer, allowedIPs: list })) }) },
  masque: { settings: object({ ...address, uri: string, privateKey: string, publicKey: string, congestion: string }) },
  freedom: { settings: object({
    domainStrategy: targetStrategy, redirect: string, userLevel: integer,
    fragment: object(fields(["packets length interval maxSplit", string])),
    noises: array(object(fields(["type packet delay applyTo", string]))),
  }) },
  blackhole: { settings: object({ response: object({ type: choice("none", "http") }) }) },
  dns: { settings: object({ ...address, network: choice("tcp", "udp"), rewriteNetwork: choice("tcp", "udp"), rewriteAddress: string, rewritePort: port,
    userLevel: integer, nonIPQuery: choice("drop", "skip", "reject"), blockTypes: array(integer),
    rules: array(object({ action: string, qType: portList, domain: scalarList, rCode: integer })) }) },
  loopback: { settings: object({ inboundTag: string }) },
});

export const xrayRule = object({
  type: { const: "field" },
  ...fields(["domain domains ip sourceIP source inboundTag protocol user localIP process localOS", scalarList], ["port sourcePort localPort vlessRoute", portList], ["attrs", map(string)],
    ["network", choice("tcp", "udp", "tcp,udp")], ["outboundTag balancerTag ruleTag", string]),
});
const dnsServer = object({
  ...fields(["id address clientIp tag", string], ["skipFallback finalQuery disableCache serveStale", boolean],
    ["domains expectIPs expectedIPs unexpectedIPs", list], ["timeoutMs serveExpiredTTL", integer]),
  port, queryStrategy: ipStrategy,
});
const dns = object({
  hosts: map(scalarList), servers: array(either(string, dnsServer)), queryStrategy: ipStrategy,
  ...fields(["clientIp tag script", string], ["disableCache serveStale disableFallback disableFallbackIfMatch enableParallelQuery useSystemHosts", boolean],
    ["serveExpiredTTL", integer]),
});
const routing = object({
  domainStrategy: choice("AsIs", "IPIfNonMatch", "IPOnDemand"),
  script: string,
  rules: array(xrayRule),
  balancers: array(object({
    tag: string, selector: list, fallbackTag: string,
    strategy: variant("type", {}, { random: {}, roundRobin: {}, leastPing: {}, leastLoad: {
      settings: object({ baselines: list, expected: integer, maxRTT: string, tolerance: number, costs: array(object({ regexp: boolean, match: string, value: number })) }),
    } }),
  })),
});
const stats = fields(["statsUserUplink statsUserDownlink statsUserOnline statsInboundUplink statsInboundDownlink statsOutboundUplink statsOutboundDownlink", boolean]);
const fake = object({ ipPool: string, poolSize: integer });

export default object({
  log: object({ access: string, error: string, loglevel: choice("debug", "info", "warning", "error", "none"), dnsLog: boolean, maskAddress: choice("", "quarter", "half", "full") }),
  dns, fakedns: either(array(fake), fake), routing, inbounds, outbounds: array(outbound),
  policy: object({ levels: map(object({ ...fields(["handshake connIdle uplinkOnly downlinkOnly bufferSize", integer]), ...stats })), system: object(stats) }),
  api: object({ tag: string, listen: string, services: list }), metrics: object({ tag: string, listen: string }),
  stats: object(),
  observatory: object({ subjectSelector: list, probeURL: string, probeInterval: string, enableConcurrency: boolean }),
  burstObservatory: object({ subjectSelector: list, pingConfig: object({ destination: string, connectivity: string, interval: string, samplingCount: integer, timeout: string }) }),
  reverse: object({ bridges: array(object({ tag: string, domain: string })), portals: array(object({ tag: string, domain: string })) }),
  geodata: object({ cron: string, outbound: string, assets: array(object({ url: string, file: string })) }),
  version: object({ min: string, max: string }), env: map(string),
});
