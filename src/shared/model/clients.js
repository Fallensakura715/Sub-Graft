import { getLocale, isEnglish, tx } from "../i18n.js";

export const CLIENTS = {
  clash: { name: "Clash", ext: "yaml", mitm: false, ruleSetNames: true, remoteSubscriptions: true },
  singbox: { name: "sing-box", ext: "json", mitm: false, ruleSetNames: true },
  xray: { name: "Xray", ext: "json", mitm: false },
  loon: { name: "Loon", ext: "conf", mitm: true, ruleSetNames: true, remoteSubscriptions: true },
  quantumultx: {
    name: "Quantumult X",
    ext: "conf",
    mitm: true,
    ruleSetNames: true,
    remoteSubscriptions: true,
  },
  shadowrocket: { name: "Shadowrocket", ext: "conf", mitm: true, optionalSubscriptionNodes: true },
};

export function supportsRemoteSubscriptions(client) {
  return Object.hasOwn(CLIENTS, client) && CLIENTS[client].remoteSubscriptions === true;
}

export function usesRemoteSubscriptions(client, config) {
  return supportsRemoteSubscriptions(client) && config?.inlineNodes !== true;
}

export function supportsOptionalSubscriptionNodes(client) {
  return Object.hasOwn(CLIENTS, client) && CLIENTS[client].optionalSubscriptionNodes === true;
}

export function excludesSubscriptionNodes(client, config) {
  return supportsOptionalSubscriptionNodes(client) && config?.excludeSubscriptionNodes === true;
}

export function embedsSubscriptionNodes(client, config) {
  return !usesRemoteSubscriptions(client, config) && !excludesSubscriptionNodes(client, config);
}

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

const RULE_TYPES = {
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
  all: "全部流量",
  native: "原生规则",
  custom: "自定义配置",
};

const RULE_TYPES_EN = {
  ruleset: "Remote Ruleset",
  domain_suffix: "Domain Suffix",
  domain: "Exact Domain",
  domain_keyword: "Domain Keyword",
  domain_regex: "Domain Regex",
  geosite: "GeoSite Category",
  ip_cidr: "IP CIDR",
  port: "Port",
  process_name: "Process Name",
  network: "Network",
  protocol: "Protocol",
  inbound_tag: "Inbound Tag",
  clash_mode: "Client Mode",
  geoip: "GeoIP Country Code",
  user_agent: "User-Agent",
  all: "All Traffic",
  native: "Native Rule",
  custom: "Custom Config",
};

export const SINGBOX_SNIFF_PROTOCOLS = [
  "http",
  "tls",
  "quic",
  "dns",
  "stun",
  "bittorrent",
  "dtls",
  "ssh",
  "rdp",
  "ntp",
];

export const XRAY_SNIFF_PROTOCOLS = [
  "http",
  "tls",
  "quic",
  "fakedns",
  "fakedns+others",
];

export const SUBSCRIPTION_ALL_ID = "__all__";
export const SUBSCRIPTION_MANUAL_ID = "__manual__";

export const SINGBOX_OUTBOUND_TYPES = [
  ["select", "selector（手动选择）"],
  ["url-test", "urltest（自动测速）"],
  ["direct", "direct（直连出站）"],
  ["socks", "socks（SOCKS 代理）"],
  ["http", "http（HTTP 代理）"],
  ["shadowsocks", "shadowsocks"],
  ["vmess", "vmess"],
  ["trojan", "trojan"],
  ["vless", "vless"],
  ["hysteria2", "hysteria2"],
  ["tuic", "tuic"],
  ["anytls", "anytls"],
  ["shadowtls", "shadowtls"],
  ["hysteria", "hysteria"],
  ["ssh", "ssh"],
  ["tor", "tor"],
  ["naive", "naive"],
  ["bridge", "bridge"],
  ["tailcat", "tailcat"],
  ["custom", "自定义 JSON 出站"],
];

const SINGBOX_OUTBOUND_TYPES_EN = [
  ["select", "Manual Selector"],
  ["url-test", "Auto Latency Test"],
  ["direct", "Direct Outbound"],
  ["socks", "SOCKS Proxy"],
  ["http", "HTTP Proxy"],
  ["shadowsocks", "Shadowsocks"],
  ["vmess", "VMess"],
  ["trojan", "Trojan"],
  ["vless", "VLESS"],
  ["hysteria2", "Hysteria2"],
  ["tuic", "TUIC"],
  ["anytls", "AnyTLS"],
  ["shadowtls", "ShadowTLS"],
  ["hysteria", "Hysteria"],
  ["ssh", "SSH"],
  ["tor", "Tor"],
  ["naive", "Naive"],
  ["bridge", "Bridge"],
  ["tailcat", "Tailcat"],
  ["custom", "Custom JSON Outbound"],
];

export function singboxOutboundTypes(locale = getLocale()) {
  return isEnglish(locale) ? SINGBOX_OUTBOUND_TYPES_EN : SINGBOX_OUTBOUND_TYPES;
}

export const SINGBOX_GROUP_TYPES = new Set(["select", "url-test"]);

export const SINGBOX_ROUTE_ACTIONS = [
  ["route", "route（路由出站）"],
  ["reject", "reject（拒绝连接）"],
  ["hijack-dns", "hijack-dns（劫持 DNS）"],
  ["sniff", "sniff（协议嗅探）"],
  ["resolve", "resolve（域名解析）"],
  ["route-options", "route-options（路由选项）"],
  ["bypass", "bypass（绕过出站）"],
];

const SINGBOX_ROUTE_ACTIONS_EN = [
  ["route", "Route to Outbound"],
  ["reject", "Reject Connection"],
  ["hijack-dns", "Hijack DNS"],
  ["sniff", "Protocol Sniff"],
  ["resolve", "Resolve Domain"],
  ["route-options", "Route Options"],
  ["bypass", "Bypass Outbound"],
];

export function singboxRouteActions(locale = getLocale()) {
  return isEnglish(locale) ? SINGBOX_ROUTE_ACTIONS_EN : SINGBOX_ROUTE_ACTIONS;
}

export const SINGBOX_DNS_ACTIONS = [
  ["route", "route（转发解析）"],
  ["reject", "reject（拒绝查询）"],
  ["route-options", "route-options（解析选项）"],
  ["predefined", "predefined（预定义应答）"],
];

const SINGBOX_DNS_ACTIONS_EN = [
  ["route", "Forward Query"],
  ["reject", "Reject Query"],
  ["route-options", "Query Options"],
  ["predefined", "Predefined Answer"],
];

export function singboxDnsActions(locale = getLocale()) {
  return isEnglish(locale) ? SINGBOX_DNS_ACTIONS_EN : SINGBOX_DNS_ACTIONS;
}

export function singboxRuleAction(rule) {
  if (rule?.action) return String(rule.action);
  if (rule?.policy === "REJECT") return "reject";
  if (rule?.action !== "" && rule?.nativeRule?.action)
    return String(rule.nativeRule.action);
  return "route";
}

export const SINGBOX_INBOUND_TYPES = [
  ["mixed", "Mixed（HTTP + SOCKS）"],
  ["tun", "TUN 虚拟网卡"],
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["direct", "Direct 端口转发"],
  ["redirect", "Redirect（Linux）"],
  ["tproxy", "TProxy（Linux）"],
];

const SINGBOX_INBOUND_TYPES_EN = [
  ["mixed", "Mixed (HTTP + SOCKS)"],
  ["tun", "TUN Virtual Interface"],
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["direct", "Direct Port Forward"],
  ["redirect", "Redirect (Linux)"],
  ["tproxy", "TProxy (Linux)"],
];

export function singboxInboundTypes(locale = getLocale()) {
  return isEnglish(locale) ? SINGBOX_INBOUND_TYPES_EN : SINGBOX_INBOUND_TYPES;
}

export const CLASH_LISTENER_TYPES = [
  ["mixed", "Mixed（HTTP + SOCKS）"],
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["redir", "Redir（Linux）"],
  ["tproxy", "TProxy（Linux）"],
  ["tunnel", "Tunnel 端口转发"],
];

const CLASH_LISTENER_TYPES_EN = [
  ["mixed", "Mixed (HTTP + SOCKS)"],
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["redir", "Redir (Linux)"],
  ["tproxy", "TProxy (Linux)"],
  ["tunnel", "Tunnel Port Forward"],
];

export function clashListenerTypes(locale = getLocale()) {
  return isEnglish(locale) ? CLASH_LISTENER_TYPES_EN : CLASH_LISTENER_TYPES;
}

export const XRAY_EXTRA_INBOUND_TYPES = [
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["tunnel", "Tunnel / 端口转发"],
];

const XRAY_EXTRA_INBOUND_TYPES_EN = [
  ["socks", "SOCKS5"],
  ["http", "HTTP"],
  ["tunnel", "Tunnel / Port Forward"],
];

export function xrayExtraInboundTypes(locale = getLocale()) {
  return isEnglish(locale) ? XRAY_EXTRA_INBOUND_TYPES_EN : XRAY_EXTRA_INBOUND_TYPES;
}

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

export function ruleTypeField(type, client) {
  if (type === "custom") return Object.hasOwn(CLIENTS, client) ? CLIENTS[client].ext.toUpperCase() : "CUSTOM";
  if (type === "all") return "*";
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
  if (client === "singbox") return type === "ruleset" ? "rule_set" : type;
  if (client === "xray") return xrayFields[type] || type;
  if (client === "quantumultx") return qxFields[type] || ruleFields[type] || type;
  return ruleFields[type] || type;
}

const normalizeRuleToken = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function ruleTypeLabel(type, client, locale = getLocale()) {
  if (isEnglish(locale)) {
    if (type === "custom") return "Custom " + (Object.hasOwn(CLIENTS, client) ? CLIENTS[client].ext.toUpperCase() : "Config");
    if (type === "all") return "All Traffic (Unconditional)";
    return RULE_TYPES_EN[type] || type;
  }
  if (type === "custom") return "自定义 " + (Object.hasOwn(CLIENTS, client) ? CLIENTS[client].ext.toUpperCase() : "CUSTOM");
  if (type === "all") return "全部流量（无匹配条件）";
  const field = ruleTypeField(type, client);
  const desc = RULE_TYPES[type] || type;
  if (
    !desc ||
    normalizeRuleToken(field) === normalizeRuleToken(desc) ||
    (type === "ip_cidr" && client === "quantumultx")
  ) {
    return field;
  }
  return field + "（" + desc + "）";
}

export function ruleTypesFor(client, locale = getLocale()) {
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
    ].map((type) => [type, ruleTypeLabel(type, client, locale)]);
  }
  const supported = [
    "ruleset",
    "domain_suffix",
    "domain",
    "domain_keyword",
    "ip_cidr",
    "port",
  ];
  if (["clash", "singbox"].includes(client)) {
    supported.push("domain_regex", "process_name", "network", "protocol");
  }
  if (client === "clash") supported.push("geosite");
  if (client === "singbox") supported.push("clash_mode");
  if (client !== "singbox") supported.push("geoip");
  if (["loon", "shadowrocket", "quantumultx"].includes(client))
    supported.push("user_agent");
  return supported.map((type) => [type, ruleTypeLabel(type, client, locale)]);
}

export const BUILTIN_TEMPLATE_NAMES = Object.freeze({
  routing: "完整分流+去广告",
  simple: "默认分流",
});

export const BUILTIN_TEMPLATE_NAMES_EN = Object.freeze({
  routing: "Full Routing + AdBlock",
  simple: "Default Routing",
});

export function templateDisplayName(templateId, fallbackName = "", locale = getLocale()) {
  const en = isEnglish(locale);
  if (templateId === "routing") return en ? BUILTIN_TEMPLATE_NAMES_EN.routing : BUILTIN_TEMPLATE_NAMES.routing;
  if (templateId === "simple") return en ? BUILTIN_TEMPLATE_NAMES_EN.simple : BUILTIN_TEMPLATE_NAMES.simple;
  if (!fallbackName || (templateId === "custom" && fallbackName === "自定义配置")) {
    return tx("自定义配置", "Custom Config", locale);
  }
  return fallbackName;
}

export function backendDisplayName(backend, locale = getLocale()) {
  if (!backend) return tx("内置后端", "Built-in Backend", locale);
  const name = typeof backend === "string" ? backend : backend.name;
  const isBuiltin = typeof backend === "object" && (backend.id === "local" || backend.id === "builtin" || backend.url === "");
  if ((isBuiltin || !name) && (!name || name === "内置后端")) {
    return tx("内置后端", "Built-in Backend", locale);
  }
  return name;
}

export function templatesFor(client, locale = getLocale()) {
  const hasNativePreset = client !== "xray";
  const en = isEnglish(locale);
  const routingDescription = en
    ? hasNativePreset
      ? "Routes traffic by local network, domain, and GeoIP rules with ad blocking."
      : "Routes traffic by local network, domain, and GeoIP rules."
    : hasNativePreset
      ? "按本地网络、域名和地理规则选择出口，并拦截广告。"
      : "按本地网络、域名和地理规则选择出口。";
  const simpleDescription = en
    ? hasNativePreset
      ? "Streamlined local, domain, and GeoIP routing ready out of the box."
      : "Keeps essential connectivity with a single proxy outbound."
    : hasNativePreset
      ? "按本地网络、域名和地理规则精简分流，开箱即用。"
      : "保留基础连接和一个代理入口。";
  return [
    {
      id: "routing",
      name: en ? BUILTIN_TEMPLATE_NAMES_EN.routing : BUILTIN_TEMPLATE_NAMES.routing,
      description: routingDescription,
      icon: "route",
      tags: en ? ["Policy Groups", "Routing Rules"] : ["策略组", "分流规则"],
    },
    {
      id: "simple",
      name: en ? BUILTIN_TEMPLATE_NAMES_EN.simple : BUILTIN_TEMPLATE_NAMES.simple,
      description: simpleDescription,
      icon: "globe",
      tags: en ? ["Starter"] : ["基础配置"],
    },
  ];
}

export function selectedTemplate(project, locale = getLocale()) {
  const { client, clients, customTemplates } = project;
  const id = clients && Object.hasOwn(clients, client) ? clients[client]?.templateId : undefined;
  return (
    templatesFor(client, locale).find((template) => template.id === id) ??
    customTemplates.find(
      (template) => template.id === id && template.client === client,
    )
  );
}

export function compatible(file, client) {
  const ext = file.ext.toLowerCase();
  if (client === "clash")
    return ["mrs", "yaml", "yml", "list", "txt"].includes(ext);
  if (client === "singbox") return ["srs", "json"].includes(ext);
  return ext === "list";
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
    ...(config.nativeBase?.ruleProviders || []),
    ...(config.nativeBase?.route?.rule_set || []),
    ...(config.rules || []).flatMap((rule) => rule.sources || []),
  ]) {
    if (!source.url) continue;
    let pathname;
    try {
      pathname = new URL(source.url).pathname;
    } catch {
      continue;
    }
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
