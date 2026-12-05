import {
  array, boolean, choice, either, fields, integer, list, map, number,
  object, scalarList, string, variant,
} from "./types.js";

// Xray-core v26.x infra/conf and https://xtls.github.io/config/.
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
  ...fields([
    "serverName fingerprint minVersion maxVersion cipherSuites masterKeyLog echServerKeys echConfigList pinnedPeerCertSha256 verifyPeerCertByName",
    string,
  ], [
    "enableSessionResumption disableSystemRoot rejectUnknownSni useSystemCA",
    boolean,
  ], ["alpn curvePreferences verifyPeerCertInNames pinnedPeerCertChainSha256", scalarList]),
  echForceQuery: choice("none", "half", "full"),
  echSockopt: sockopt,
  certificates: array(object(fields(["certificateFile keyFile", string], ["certificate key", list],
    ["ocspStapling", integer], ["oneTimeLoading buildChain", boolean], ["usage", choice("encipherment", "verify", "issue")]))),
});
const limitFallback = object(fields(["afterBytes bytesPerSec burstBytesPerSec", integer]));
const reality = object({
  ...fields([
    "masterKeyLog target dest type privateKey minClientVer maxClientVer mldsa65Seed serverName fingerprint password publicKey shortId spiderX mldsa65Verify",
    string,
  ], ["show", boolean], ["xver maxTimeDiff", integer], ["serverNames shortIds", list]),
  limitFallbackUpload: limitFallback,
  limitFallbackDownload: limitFallback,
});
const ws = object({ ...fields(["host path", string], ["acceptProxyProtocol", boolean], ["heartbeatPeriod", integer]), headers: map(string) });
const httpupgrade = object({ ...fields(["host path", string], ["acceptProxyProtocol", boolean]), headers: map(string) });
const finalmaskEntry = variant("type", {}, {
  fragment: { settings: object(fields(["packets length interval maxSplit", string])) },
  noise: { settings: object({ reset: integer, noise: array(object(fields(["rand type packet delay", string]))) }) },
  salamander: { settings: object({ password: string }) },
  sudoku: { settings: object(fields(["password customTable", string], ["ascii", choice("prefer_entropy", "prefer_ascii")], ["paddingMin paddingMax", integer])) },
  "header-dns": { settings: object({ domain: string }) },
  "header-dtls": { settings: object() },
  "header-srtp": { settings: object() },
  "header-utp": { settings: object() },
  "header-wechat": { settings: object() },
  "header-wireguard": { settings: object() },
  "mkcp-aes128gcm": { settings: object({ password: string }) },
  "mkcp-original": { settings: object() },
  "xdns": { settings: object({ resolvers: list }) },
  "xicmp": { settings: object({ ip: string, id: integer }) },
  filter: { settings: object(fields(["allowedSourceIPs blockedSourceIPs", list])) },
});
const hysteriaMasquerade = object({
  type: choice("", "file", "proxy", "string"),
  ...fields(["dir url content", string], ["rewriteHost insecure", boolean], ["statusCode", integer]),
  headers: map(string),
});
const transportNames = choice("raw", "tcp", "ws", "xhttp", "grpc", "httpupgrade", "kcp", "hysteria", "masque", "xdrive");
const stream = variant(["network", "method"], {
  address: string,
  port,
  security: choice("none", "tls", "reality"),
  tlsSettings: tls,
  realitySettings: reality,
  sockopt,
  finalmask: object({
    tcp: array(finalmaskEntry),
    udp: array(finalmaskEntry),
    quicParams: object({
      congestion: choice("bbr", "reno", "brutal"),
      brutalUp: string,
      brutalDown: string,
      udpHop: object({ port: string, interval: range }),
    }),
  }),
}, {
  raw: { rawSettings: object({
    acceptProxyProtocol: boolean,
    header: variant("type", {}, { none: {}, http: { request: object({ version: string, method: string, path: list, headers }), response: object({ version: string, status: string, reason: string, headers }) } }),
  }) },
  tcp: { tcpSettings: object({ acceptProxyProtocol: boolean }) },
  ws: { wsSettings: ws },
  xhttp: { xhttpSettings: object({
    ...fields(["host path xPaddingKey xPaddingHeader xPaddingPlacement xPaddingMethod uplinkHTTPMethod sessionIDPlacement sessionIDKey sessionIDTable seqPlacement seqKey uplinkDataPlacement uplinkDataKey", string],
      ["noGRPCHeader noSSEHeader xPaddingObfsMode", boolean], ["scMaxBufferedPosts serverMaxHeaderBytes", integer],
      ["xPaddingBytes sessionIDLength uplinkChunkSize scMaxEachPostBytes scMinPostsIntervalMs scStreamUpServerSecs", range]),
    mode: choice("auto", "packet-up", "stream-up", "stream-one"), headers: map(string),
    xmux: object(fields(["maxConcurrency maxConnections cMaxReuseTimes hMaxRequestTimes hMaxReusableSecs", range], ["hKeepAlivePeriod", integer])),
    downloadSettings: object({ address: string, port, network: transportNames, method: transportNames, security: choice("none", "tls", "reality"), tlsSettings: tls, realitySettings: reality, xhttpSettings: object({ host: string, path: string, mode: string, headers }) }),
  }) },
  grpc: { grpcSettings: object({ serviceName: string, authority: string, multiMode: boolean, idle_timeout: integer, health_check_timeout: integer, permit_without_stream: boolean, initial_windows_size: integer, user_agent: string }) },
  httpupgrade: { httpupgradeSettings: httpupgrade },
  kcp: { kcpSettings: object(fields(["mtu tti uplinkCapacity downlinkCapacity cwndMultiplier maxSendingWindow", integer], ["seed", string])) },
  hysteria: { hysteriaSettings: object({ version: { const: 2 }, auth: string, udpIdleTimeout: integer, masquerade: hysteriaMasquerade }) },
  masque: { masqueSettings: object({ host: string, path: string, user: string, pass: string, headers: map(string),
    warp: object({ privateKey: string, publicKey: string, address: list }) }) },
  xdrive: { xdriveSettings: object(fields(["backend folderId token refreshToken clientId clientSecret", string])) },
});

const sniffing = object({
  enabled: boolean,
  destOverride: array(choice("http", "tls", "quic", "fakedns", "fakedns+others")),
  ...fields(["domainsExcluded ipsExcluded", list], ["metadataOnly routeOnly", boolean]),
});
const fallback = object({
  ...fields(["name alpn path type", string], ["xver", integer]),
  dest: either(port, string),
});
const vlessInboundUser = object({
  id: string,
  level: integer,
  email: string,
  flow: choice("", "xtls-rprx-vision"),
  reverse: object({ tag: string }),
});
const vmessInboundUser = object({ id: string, level: integer, email: string });
const trojanInboundUser = object({ password: string, level: integer, email: string });
const ssCipher = choice(
  "2022-blake3-aes-128-gcm",
  "2022-blake3-aes-256-gcm",
  "2022-blake3-chacha20-poly1305",
  "aes-256-gcm",
  "aes-128-gcm",
  "chacha20-ietf-poly1305",
  "xchacha20-ietf-poly1305",
);
const ssInboundUser = object({ password: string, method: ssCipher, level: integer, email: string });
const hysteriaInboundUser = object({ auth: string, level: integer, email: string });
const masqueInboundUser = object({ email: string, pass: string, level: integer });
const wgInboundPeer = object({
  publicKey: string,
  preSharedKey: string,
  keepAlive: integer,
  allowedIPs: list,
  email: string,
  level: integer,
});
const socksInboundSettings = object({ auth: choice("noauth", "password"), accounts: array(credentials), ip: string, udp: boolean, userLevel: integer });
const tunnelInboundSettings = object({
  address: string, port, network: choice("tcp", "udp", "tcp,udp"), followRedirect: boolean, userLevel: integer,
  allowedNetwork: choice("tcp", "udp", "tcp,udp"), rewriteAddress: string, rewritePort: port, portMap: map(string),
});

const inbounds = array(variant("protocol", { tag: string, listen: string, port: portList, sniffing, streamSettings: stream }, {
  vless: { settings: object({ users: array(vlessInboundUser), clients: array(vlessInboundUser), flow: choice("", "xtls-rprx-vision"), decryption: string, fallbacks: array(fallback) }) },
  vmess: { settings: object({ users: array(vmessInboundUser), clients: array(vmessInboundUser) }) },
  trojan: { settings: object({ users: array(trojanInboundUser), clients: array(trojanInboundUser), fallbacks: array(fallback) }) },
  shadowsocks: { settings: object({ network: choice("tcp", "udp", "tcp,udp"), method: ssCipher, password: string, level: integer, email: string, users: array(ssInboundUser), clients: array(ssInboundUser) }) },
  hysteria: { settings: object({ version: { const: 2 }, users: array(hysteriaInboundUser) }) },
  wireguard: { settings: object({ secretKey: string, peers: array(wgInboundPeer), mtu: integer }) },
  masque: { settings: object({ users: array(masqueInboundUser), clients: array(masqueInboundUser), address: list, mtu: integer }) },
  socks: { settings: socksInboundSettings },
  mixed: { settings: socksInboundSettings },
  http: { settings: object({ accounts: array(credentials), allowTransparent: boolean, userLevel: integer }) },
  tun: { settings: object({ name: string, desc: string, guid: string, mtu: integer, userLevel: integer, gateway: list, dns: list,
    autoSystemRoutingTable: list, autoOutboundsInterface: string, autoSystemDnsToGateway: boolean, autoSystemWfpBlockLeak: list }) },
  tunnel: { settings: tunnelInboundSettings },
  "dokodemo-door": { settings: tunnelInboundSettings },
}));

const address = { address: string, port };
const multiplex = object({ enabled: boolean, concurrency: integer, xudpConcurrency: integer, xudpProxyUDP443: choice("reject", "allow", "skip") });
const vmess = { id: string, level: integer, email: string, security: choice("auto", "aes-128-gcm", "chacha20-poly1305", "none", "zero"), multiplex };
const vless = { id: string, level: integer, email: string, encryption: string, flow: choice("", "xtls-rprx-vision", "xtls-rprx-vision-udp443"), reverse: object({ tag: string, sniffing }), multiplex };
const remote = extra => object({ ...address, ...extra });
const finalRule = object({
  action: choice("allow", "block"),
  network: either(choice("tcp", "udp", "tcp,udp"), list),
  port: portList,
  ip: list,
  blockDelay: string,
});
const outbound = variant("protocol", {
  tag: string, sendThrough: string, targetStrategy, streamSettings: stream,
  mux: multiplex,
}, {
  vless: { settings: object({ ...address, ...vless, vnext: array(remote({ users: array(object(vless)) })) }) },
  vmess: { settings: object({ ...address, ...vmess, vnext: array(remote({ users: array(object(vmess)) })) }) },
  trojan: { settings: object({ ...address, password: string, level: integer, email: string, servers: array(remote({ password: string, level: integer, email: string })) }) },
  shadowsocks: { settings: object({ ...address, method: ssCipher, password: string, level: integer, email: string,
    servers: array(remote({ method: ssCipher, password: string, level: integer, email: string, uot: boolean, UoTVersion: integer })) }) },
  socks: { settings: object({ ...address, user: string, pass: string, level: integer, email: string, servers: array(remote({ users: array(credentials) })) }) },
  http: { settings: object({ ...address, user: string, pass: string, level: integer, email: string, headers: map(string), servers: array(remote({ users: array(credentials) })) }) },
  hysteria: { settings: object({ ...address, version: { const: 2 } }) },
  wireguard: { settings: object({ secretKey: string, address: list, mtu: integer, workers: integer, domainStrategy: targetStrategy, reserved: array(integer),
    peers: array(object({ publicKey: string, preSharedKey: string, endpoint: string, keepAlive: integer, allowedIPs: list })) }) },
  masque: { settings: object({ ...address, uri: string, privateKey: string, publicKey: string, congestion: string }) },
  freedom: { settings: object({
    domainStrategy: targetStrategy, redirect: string, userLevel: integer, proxyProtocol: choice(0, 1, 2),
    finalRules: array(finalRule),
    fragment: object(fields(["packets length interval maxSplit", string])),
    noises: array(object(fields(["type packet delay applyTo", string]))),
  }) },
  direct: { settings: object({ redirect: string, userLevel: integer, proxyProtocol: choice(0, 1, 2), finalRules: array(finalRule) }) },
  blackhole: { settings: object({ response: object({ type: choice("none", "http") }) }) },
  block: { settings: object({ response: object({ type: choice("none", "http") }) }) },
  dns: { settings: object({ ...address, network: choice("tcp", "udp"), rewriteNetwork: choice("tcp", "udp"), rewriteAddress: string, rewritePort: port,
    userLevel: integer, nonIPQuery: choice("drop", "skip", "reject"), blockTypes: array(integer),
    rules: array(object({ action: string, qType: portList, domain: scalarList, rCode: integer })) }) },
  loopback: { settings: object({ inboundTag: string }) },
});

export const xrayRule = object({
  type: { const: "field" },
  ...fields(["domain domains ip sourceIP source inboundTag protocol user localIP process localOS", scalarList], ["port sourcePort localPort vlessRoute", portList], ["attrs", map(string)],
    ["network", choice("tcp", "udp", "tcp,udp")], ["outboundTag balancerTag ruleTag", string]),
  webhook: object({ url: string, deduplication: integer, headers: map(string) }),
});
const dnsServer = object({
  ...fields(["id address clientIp tag", string], ["skipFallback finalQuery disableCache serveStale", boolean],
    ["domains expectedIPs expectIPs unexpectedIPs", list], ["timeoutMs serveExpiredTTL", integer]),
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
  burstObservatory: object({ subjectSelector: list, pingConfig: object({ destination: string, connectivity: string, interval: string, sampling: integer, timeout: string, httpMethod: choice("HEAD", "GET") }) }),
  geodata: object({ cron: string, outbound: string, assets: array(object({ url: string, file: string })) }),
  version: object({ min: string, max: string }), env: map(string),
});
