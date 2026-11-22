export const CLIENTS = {
  mihomo: { name: "Mihomo", ext: "yaml", mitm: false, ruleSetNames: true },
  singbox: { name: "sing-box", ext: "json", mitm: false, ruleSetNames: true },
  loon: { name: "Loon", ext: "conf", mitm: true },
  quantumultx: { name: "Quantumult X", ext: "conf", mitm: true, ruleSetNames: true },
  shadowrocket: { name: "Shadowrocket", ext: "conf", mitm: true },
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
  ip_cidr: "IP CIDR",
  port: "端口",
  process_name: "进程名称",
  network: "网络类型",
  protocol: "协议",
  clash_mode: "客户端模式",
  geoip: "GeoIP 国家代码",
  user_agent: "User-Agent",
  native: "原生规则",
  custom: "自定义配置",
};
const ruleFields = {
  ruleset: "RULE-SET", domain: "DOMAIN", domain_suffix: "DOMAIN-SUFFIX",
  domain_keyword: "DOMAIN-KEYWORD", ip_cidr: "IP-CIDR", port: "DST-PORT",
  process_name: "PROCESS-NAME", network: "NETWORK", protocol: "PROTOCOL",
  clash_mode: "MODE", geoip: "GEOIP", user_agent: "USER-AGENT", native: "native",
};
export function ruleTypeLabel(type, client) {
  if (type === "custom") return "自定义 " + CLIENTS[client].ext.toUpperCase();
  const qxFields = {domain:"host",domain_suffix:"host-suffix",domain_keyword:"host-keyword",ip_cidr:"ip-cidr / ip6-cidr",port:"dest-port",geoip:"geoip",user_agent:"user-agent",ruleset:"filter_remote"};
  const field = client === "singbox" ? (type === "ruleset" ? "rule_set" : type)
    : client === "quantumultx" ? qxFields[type] || ruleFields[type] : ruleFields[type];
  return (field || type) + "（" + (RULE_TYPES[type] || type) + "）";
}
export function ruleTypesFor(client) {
  const supported = ["ruleset", "domain_suffix", "domain", "domain_keyword", "ip_cidr", "port"];
  if (["mihomo", "singbox"].includes(client)) supported.push("process_name", "network", "protocol");
  if (client === "singbox") supported.push("clash_mode");
  if (client !== "singbox") supported.push("geoip");
  if (["loon", "shadowrocket", "quantumultx"].includes(client)) supported.push("user_agent");
  return supported.map(type => [type, ruleTypeLabel(type, client)]);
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
  for (const kind of ["servers", "rules", "policies"])
    if (Array.isArray(c.dns[kind])) c.dns[kind] = c.dns[kind].filter(active("dns." + kind));
  for (const key of Object.keys(c.nativeExtensionEntries || {}))
    c.nativeExtensionEntries[key] = c.nativeExtensionEntries[key].filter(active("extensions:" + key));
  for (const path of ["dns.servers", "dns.nameservers", "dns.defaultNameservers", "dns.proxyNameservers", "dns.fallback"]) {
    const key = path.slice(4);
    if (typeof c.dns[key] === "string") {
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
  for (const path of ["tun", "mixed"])
    if (!isEntryEnabled(c, "inbound.entries", path)) c.inbound[path] = false;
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
    },
    nativeExtensionEntries: {
      dns: [],
      rules: [],
      groups: [],
      inbounds: [],
      panel: [],
      mitm: [],
    },
    nodes: [],
    nodeWarnings: [],
    dnsTab: "servers",
    mitmTab: "rewrite",
  };
  if (id === "mihomo")
    return {
      ...base,
      dns: {
        enabled: true,
        listen: "127.0.0.1:1053",
        mode: "redir-host",
        fakeip: "198.18.0.1/16",
        fakeip6: "",
        fakeFilter: "*.lan\nlocalhost.ptlogin2.qq.com",
        nameservers: "https://1.1.1.1/dns-query",
        defaultNameservers: "223.5.5.5\n1.1.1.1",
        proxyNameservers: "223.5.5.5",
        fallback: "",
        respectRules: false,
        policies: [],
      },
      inbound: {
        mixed: true,
        listen: "127.0.0.1",
        port: 7890,
        allowLan: false,
        username: "",
        password: "",
        tun: false,
        stack: "mixed",
        device: "utun",
        mtu: 1500,
        autoRoute: true,
        strictRoute: true,
      },
      panel: {
        enabled: false,
        listen: "127.0.0.1:9090",
        ui: "ui",
        url: "",
        secret: "",
      },
    };
  if (id === "singbox")
    return {
      ...base,
      version: "1.15",
      ruleDownload: "PROXY",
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
          },
        ],
        rules: [],
        final: "dns-remote",
        strategy: "prefer_ipv4",
        reverse: true,
        cache: true,
      },
      inbound: {
        mixed: true,
        listen: "127.0.0.1",
        port: 7890,
        username: "",
        password: "",
        tun: false,
        device: "",
        address: "172.18.0.1/30",
        mtu: 1500,
        autoRoute: true,
        strictRoute: true,
        dnsMode: "hijack",
      },
      panel: {
        enabled: false,
        listen: "127.0.0.1:9090",
        ui: "ui",
        url: "",
        secret: "",
      },
    };
  const mitm = {
    enabled: false,
    hostname: "",
    p12: "",
    passphrase: "",
    h2: true,
    rewrite: "",
    script: "",
  };
  if (id === "loon")
    return {
      ...base,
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
      dns: {
        servers: "223.5.5.5\n1.1.1.1",
        doh: "https://1.1.1.1/dns-query",
        noSystem: false,
        noIpv6: true,
        policies: "",
      },
      inbound: {},
      panel: {},
      mitm,
    };
  return {
    ...base,
    dns: { servers: "223.5.5.5, 1.1.1.1", fallback: "", hosts: "" },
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
      Object.keys(CLIENTS).map((id) => [id, {
        inboundEntries: ["mixed", "tun"],
        mitmEntries: ["https", "rewrite", "script"],
      }]),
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
  if (!custom && t) {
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
      c.inbound.password = "";
      c.inbound.username = "";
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
    if (
      !p.clients[id] ||
      !Array.isArray(p.clients[id].rules) ||
      !Array.isArray(p.clients[id].groups)
    )
      throw Error("缺少客户端配置：" + id);
    clean.clients[id] = {
      ...defaultClient(id),
      ...p.clients[id],
      nativeExtensions: {
        ...defaultClient(id).nativeExtensions,
        ...p.clients[id].nativeExtensions,
      },
      nativeExtensionEntries: Object.fromEntries(
        Object.keys(defaultClient(id).nativeExtensionEntries).map((key) => [
          key,
          Array.isArray(p.clients[id].nativeExtensionEntries?.[key])
            ? p.clients[id].nativeExtensionEntries[key].map((item) => ({
                id: String(item.id || uid()),
                name: String(item.name ?? ""),
                ...(item.remote === true ? { remote: true } : {}),
                values: String(item.values || ""),
              }))
            : [],
        ]),
      ),
      mitmTab: ["rewrite", "hostnames", "certificate"].includes(p.clients[id].mitmTab)
        ? p.clients[id].mitmTab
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
