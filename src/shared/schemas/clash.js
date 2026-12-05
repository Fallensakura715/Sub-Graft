import { boolean, choice, fields, integer, list, map, object, scalarList, string, array, either, variant } from "./types.js";
import example from "./clash-example.json" with { type: "json" };

// Derived from Clash YAML configuration schema documentation (https://wiki.metacubex.one/en/config/).
const headers = map(scalarList);
const tls = object(fields(["certificate private-key ech-key", string], ["custom-certificates", list]));
const echOpts = object({ enable: boolean, config: string, "query-server-name": string });
const group = object({
  ...fields(["name url filter exclude-filter exclude-type interface-name expected-status icon dialer-proxy", string],
    ["proxies use", list], ["interval lazy-timeout timeout tolerance max-failed-times routing-mark", integer],
    ["lazy disable-udp hidden include-all include-all-proxies include-all-providers", boolean]),
  type: choice("select", "url-test", "fallback", "load-balance", "relay"),
  strategy: choice("consistent-hashing", "round-robin", "sticky-sessions"),
});
const provider = object({
  type: choice("http", "file", "inline"),
  ...fields(["url path proxy filter exclude-filter exclude-type", string], ["interval size-limit", integer]),
  header: headers,
  "health-check": object(fields(["enable lazy", boolean], ["url expected-status", string], ["interval timeout", integer])),
  override: object(fields(["additional-prefix additional-suffix dialer-proxy interface-name", string],
    ["udp tfo mptcp skip-cert-verify udp-over-tcp", boolean], ["routing-mark", integer])),
});
const tun = object({
  ...fields(["device", string], ["enable auto-route strict-route auto-detect-interface auto-redirect endpoint-independent-nat iproute2-table-index-auto", boolean],
    ["mtu gso-max-size iproute2-table-index iproute2-rule-index auto-redirect-input-mark auto-redirect-output-mark udp-timeout", integer],
    ["dns-hijack inet4-address inet6-address route-address route-exclude-address route-address-set route-exclude-address-set include-interface exclude-interface include-package exclude-package include-uid-range exclude-uid-range inet4-route-address inet6-route-address inet4-route-exclude-address inet6-route-exclude-address", list],
    ["gso disable-icmp-forwarding", boolean], ["include-uid exclude-uid include-android-user", array(integer)]),
  stack: choice("system", "gvisor", "mixed"),
});
const dns = object({
  ...fields(["enable ipv6 prefer-h3 use-hosts use-system-hosts respect-rules direct-nameserver-follow-policy fallback-lazy-query", boolean],
    ["ipv6-timeout cache-max-size fake-ip-ttl listen-routing-mark", integer], ["listen fake-ip-range fake-ip-range6", string],
    ["default-nameserver nameserver proxy-server-nameserver direct-nameserver fallback fake-ip-filter", list],
    ["nameserver-policy proxy-server-nameserver-policy", map(scalarList)]),
  "enhanced-mode": choice("redir-host", "fake-ip"),
  "fake-ip-filter-mode": choice("blacklist", "whitelist", "rule"),
  "cache-algorithm": choice("lru", "arc"),
  "fallback-filter": object(fields(["geoip", boolean], ["geoip-code", string], ["domain ipcidr geosite", list])),
});
const proxy = variant("type", {
  ...fields(["name server interface-name dialer-proxy ip-version fingerprint client-fingerprint sni servername", string],
    ["udp tfo mptcp skip-cert-verify", boolean], ["port routing-mark", integer], ["alpn", list]),
  "ech-opts": echOpts,
}, example.proxyTypes);
const listener = variant("type", {
  ...fields(["name listen proxy rule", string], ["udp", boolean]),
  port: either(integer, string), users: array(object({ username: string, password: string })),
}, example.listenerTypes);

export default object({
  ...fields(["allow-lan ipv6 unified-delay tcp-concurrent geo-auto-update geodata-mode etag-support disable-keep-alive inbound-tfo inbound-mptcp", boolean],
    ["port socks-port redir-port tproxy-port mixed-port geo-update-interval routing-mark keep-alive-idle keep-alive-interval external-controller-routing-mark", integer],
    ["bind-address interface-name global-ua external-controller external-controller-tls external-controller-unix external-controller-pipe external-doh-server external-ui external-ui-name external-ui-url secret ss-config vmess-config", string],
    ["authentication skip-auth-prefixes lan-allowed-ips lan-disallowed-ips rules", list]),
  mode: choice("rule", "global", "direct"),
  "log-level": choice("silent", "error", "warning", "info", "debug"),
  "find-process-mode": choice("strict", "always", "off"),
  "global-client-fingerprint": choice("chrome", "firefox", "safari", "ios", "android", "edge", "360", "qq", "random", "none"),
  "geodata-loader": choice("standard", "memconservative"),
  "geosite-matcher": choice("succinct", "mph"),
  hosts: map(scalarList), dns, tun, tls,
  "external-controller-cors": object({ "allow-origins": list, "allow-private-network": boolean }),
  "geox-url": object(fields(["geoip geosite mmdb asn", string])),
  profile: object(fields(["store-selected store-fake-ip", boolean])),
  ntp: object(fields(["enable write-to-system", boolean], ["server dialer-proxy", string], ["port interval", integer])),
  sniffer: object({
    ...fields(["enable force-dns-mapping parse-pure-ip override-destination", boolean], ["force-domain skip-domain skip-src-address skip-dst-address", list]),
    sniff: object(Object.fromEntries(["HTTP", "TLS", "QUIC"].map(name => [name, object({ ports: array(either(integer, string)), "override-destination": boolean })]))),
  }),
  tunnels: array(either(string, object({ network: list, address: string, target: string, proxy: string }))),
  "tuic-server": object({
    ...fields(["enable", boolean], ["listen certificate private-key congestion-controller", string],
      ["token alpn", list], ["max-idle-time authentication-timeout max-udp-relay-packet-size cwnd", integer]),
    users: map(string),
  }),
  iptables: object(fields(["enable dns-redirect", boolean], ["inbound-interface", string], ["bypass", list])),
  experimental: object(fields(["quic-go-disable-gso quic-go-disable-ecn dialer-ip4p-convert", boolean])),
  "clash-for-android": object(fields(["append-system-dns", boolean], ["ui-subtitle-pattern", string])),
  proxies: array(proxy),
  "proxy-groups": array(group),
  "proxy-providers": map(provider),
  "rule-providers": map(object({
    ...fields(["url path proxy", string], ["interval size-limit", integer]),
    type: choice("http", "file", "inline"),
    behavior: choice("domain", "ipcidr", "classical"),
    format: choice("yaml", "text", "mrs"),
    header: headers, payload: list,
  })),
  "sub-rules": map(list),
  listeners: array(listener),
});
