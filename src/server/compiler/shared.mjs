import YAML from "yaml";
import {
  CLIENTS,
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
  fileTag,
  lines,
} from "../../shared/model.js";
import { parseJsonc } from "./jsonc.mjs";

export {
  stripJsonComments,
  parseJsonc,
  stringifyJsonWithComments,
} from "./jsonc.mjs";
export {
  parseIni,
  parseIniWithComments,
  validateConf,
  mergeIni,
} from "./ini.mjs";
export {
  createDisabledComments,
  addArrayComment,
  shiftArrayComments,
  addMapComment,
  addExtensionComment,
  stringifyYamlWithComments,
} from "./comments.mjs";
export {
  fullConfigSections,
  sectionError,
  deepMerge,
  validateConfigText,
  parseConfigSection,
  validateConfigSection,
  extractConfigSection,
} from "./sections.mjs";

export const ruleMap = {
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
};

export const tagAlias = (tag) =>
  tag === "🟢 DIRECT" ? "DIRECT" : tag === "🔴 REJECT" ? "REJECT" : tag;

export const optInt = (value) => {
  if (value === "" || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && Number.isInteger(n) ? n : undefined;
};

const GO_DURATION_RE = /^(?:(\d+(?:\.\d+)?)(ns|us|µs|μs|ms|s|m|h))+$/i;

export function parseDurationSeconds(v) {
  if (v === "" || v === null || v === undefined) return undefined;
  if (typeof v === "number")
    return Number.isFinite(v) ? Math.round(v) : undefined;
  const s = String(v).trim();
  if (!s) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Math.round(Number(s));
  if (!GO_DURATION_RE.test(s)) return undefined;
  let total = 0;
  for (const [, num, unit] of s.matchAll(
    /(\d+(?:\.\d+)?)(ns|us|µs|μs|ms|s|m|h)/gi,
  )) {
    const n = Number(num);
    const u = unit.toLowerCase();
    if (u === "h") total += n * 3600;
    else if (u === "m") total += n * 60;
    else if (u === "s") total += n;
    else if (u === "ms") total += n / 1000;
    else if (u === "us" || u === "µs" || u === "μs") total += n / 1e6;
    else if (u === "ns") total += n / 1e9;
  }
  return Math.round(total);
}

export function formatDuration(v, fallback = "300s") {
  if (v === "" || v === null || v === undefined) return fallback;
  if (typeof v === "number") {
    return Number.isFinite(v) && v > 0 ? `${Math.round(v)}s` : fallback;
  }
  const s = String(v).trim();
  if (!s) return fallback;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? `${Math.round(n)}s` : fallback;
  }
  if (GO_DURATION_RE.test(s)) return s;
  return fallback;
}

export function parseHostsMap(text) {
  const entries = {};
  for (const raw of String(text || "").split(/\r?\n/)) {
    const item = raw.trim();
    if (!item || /^[#;]/.test(item)) continue;
    const match = /^([^\s=:]+)\s*(?:=|:|\s+)\s*(.+)$/.exec(item);
    if (!match) continue;
    const [, host, target] = match;
    const values = target
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 1) entries[host] = values[0];
    else if (values.length > 1) entries[host] = values;
  }
  return Object.keys(entries).length ? entries : null;
}

export const line = (v, label = "字段") => {
  v = String(v ?? "");
  if (/[\r\n]/.test(v)) throw Error(label + "不能包含换行");
  return v;
};

export const atom = (v, label) => {
  v = line(v, label);
  if (/[=,]/.test(v)) throw Error(label + "不能包含逗号或等号");
  return v;
};

export const unique = (x) => [...new Set(x)];

export function compileNodeRegex(pattern) {
  const raw = String(pattern || "").trim();
  if (!raw) return null;
  let flags = "";
  let body = raw;
  const leading = /^\(\?([imsU]+)(?:-[imsU]+)?\)/.exec(body);
  if (leading) {
    for (const ch of leading[1]) {
      if ((ch === "i" || ch === "m" || ch === "s") && !flags.includes(ch)) {
        flags += ch;
      }
    }
    body = body.slice(leading[0].length);
  }
  try {
    return new RegExp(body, flags);
  } catch (err) {
    throw new Error(`正则表达式无效「${raw}」：${err.message}`);
  }
}

export function groupIncludedSubscriptions(g) {
  if (Array.isArray(g?.includeSubscriptions)) return g.includeSubscriptions;
  return g?.includeNodes ? [SUBSCRIPTION_ALL_ID] : [];
}

export function members(g, c) {
  const subIds = groupIncludedSubscriptions(g);
  let matchedNodes = [];
  if (subIds.length > 0) {
    const allNodes = Array.isArray(c.nodes) ? c.nodes : [];
    const selected = subIds.includes(SUBSCRIPTION_ALL_ID)
      ? allNodes
      : allNodes.filter((n) => {
          const ids = Array.isArray(n?._subIds)
            ? n._subIds
            : n?._subId
              ? [n._subId]
              : [SUBSCRIPTION_MANUAL_ID];
          return ids.some((id) => subIds.includes(id));
        });
    let incRe = null;
    let excRe = null;
    try {
      incRe = compileNodeRegex(g.filter);
    } catch {
      incRe = null;
    }
    try {
      excRe = compileNodeRegex(g.excludeFilter);
    } catch {
      excRe = null;
    }
    matchedNodes = selected
      .map((n) => n?.name || n?.tag)
      .filter((name) => {
        if (!name) return false;
        if (incRe && !incRe.test(name)) return false;
        if (excRe && excRe.test(name)) return false;
        return true;
      });
  }
  return unique([...matchedNodes, ...(g.members || [])]);
}

export const DIALER_JSON_KEYS = [
  "detour",
  "bind_interface",
  "inet4_bind_address",
  "inet6_bind_address",
  "bind_address_no_port",
  "protect_path",
  "routing_mark",
  "reuse_addr",
  "netns",
  "connect_timeout",
  "tcp_fast_open",
  "tcp_multi_path",
  "disable_tcp_keep_alive",
  "tcp_keep_alive",
  "tcp_keep_alive_interval",
  "udp_fragment",
  "domain_resolver",
  "network_strategy",
  "network_type",
  "fallback_network_type",
  "fallback_delay",
];

export const SINGBOX_REMOVED_OUTBOUND_TYPES = new Set(["block", "dns"]);

export const SINGBOX_DNS_RULE_MATCH_KEYS = [
  "domain",
  "domain_suffix",
  "domain_keyword",
  "domain_regex",
  "ip_cidr",
  "process_name",
  "port",
  "query_type",
  "rule_set",
  "clash_mode",
  "network",
  "protocol",
];

export const SINGBOX_ROUTE_RULE_MATCH_KEYS = [
  "domain",
  "domain_suffix",
  "domain_keyword",
  "domain_regex",
  "ip_cidr",
  "process_name",
  "port",
  "network",
  "protocol",
  "clash_mode",
  "ip_is_private",
  "rule_set",
];

export const SINGBOX_PROTOCOL_OUTBOUND_KEYS = [
  "type",
  "tag",
  "server",
  "server_port",
  "username",
  "password",
  "uuid",
  "method",
  "network",
  ...DIALER_JSON_KEYS,
];

export function classifySingboxRuleType(
  rule,
  matchKeys,
  { allowRuleSetClashMode = false, fallback = "native" } = {},
) {
  if (!rule || typeof rule !== "object") return fallback;
  if (rule.type === "logical") return fallback;
  const matched = matchKeys.filter((k) => rule[k] !== undefined);
  if (
    allowRuleSetClashMode &&
    matched.length === 2 &&
    matched.includes("rule_set") &&
    matched.includes("clash_mode")
  ) {
    return "rule_set";
  }
  return matched.length === 1 ? matched[0] : fallback;
}

export function extractSingboxDialerFields(o = {}, tagAliasFn = (x) => x) {
  const listJoin = (v) =>
    Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "";
  return {
    detour: o.detour ? tagAliasFn(String(o.detour)) : "",
    bindInterface: o.bind_interface ? String(o.bind_interface) : "",
    inet4BindAddress: o.inet4_bind_address ? String(o.inet4_bind_address) : "",
    inet6BindAddress: o.inet6_bind_address ? String(o.inet6_bind_address) : "",
    bindAddressNoPort: Boolean(o.bind_address_no_port),
    protectPath: o.protect_path ? String(o.protect_path) : "",
    routingMark: o.routing_mark != null ? String(o.routing_mark) : "",
    reuseAddr: Boolean(o.reuse_addr),
    netns: o.netns ? String(o.netns) : "",
    connectTimeout: o.connect_timeout ? String(o.connect_timeout) : "",
    tcpFastOpen: Boolean(o.tcp_fast_open),
    tcpMultiPath: Boolean(o.tcp_multi_path),
    disableTcpKeepAlive: Boolean(o.disable_tcp_keep_alive),
    tcpKeepAlive: o.tcp_keep_alive ? String(o.tcp_keep_alive) : "",
    tcpKeepAliveInterval: o.tcp_keep_alive_interval
      ? String(o.tcp_keep_alive_interval)
      : "",
    udpFragment: Boolean(o.udp_fragment),
    domainResolver:
      typeof o.domain_resolver === "string"
        ? o.domain_resolver
        : o.domain_resolver?.server
          ? String(o.domain_resolver.server)
          : "",
    networkStrategy: o.network_strategy ? String(o.network_strategy) : "",
    networkType: listJoin(o.network_type),
    fallbackNetworkType: listJoin(o.fallback_network_type),
    fallbackDelay: o.fallback_delay ? String(o.fallback_delay) : "",
  };
}

export function applySingboxDialerFields(
  obj,
  g,
  { outboundRef = (x) => x, dnsRef = (x) => x } = {},
) {
  for (const key of DIALER_JSON_KEYS) delete obj[key];
  if (g.detour) obj.detour = outboundRef(String(g.detour).trim());
  if (g.bindInterface) obj.bind_interface = String(g.bindInterface).trim();
  if (g.inet4BindAddress)
    obj.inet4_bind_address = String(g.inet4BindAddress).trim();
  if (g.inet6BindAddress)
    obj.inet6_bind_address = String(g.inet6BindAddress).trim();
  if (g.bindAddressNoPort) obj.bind_address_no_port = true;
  if (g.protectPath) obj.protect_path = String(g.protectPath).trim();
  if (
    g.routingMark !== "" &&
    g.routingMark !== undefined &&
    g.routingMark !== null
  ) {
    const n = optInt(g.routingMark);
    obj.routing_mark = n !== undefined ? n : String(g.routingMark).trim();
  }
  if (g.reuseAddr) obj.reuse_addr = true;
  if (g.netns) obj.netns = String(g.netns).trim();
  if (g.connectTimeout) obj.connect_timeout = String(g.connectTimeout).trim();
  if (g.tcpFastOpen) obj.tcp_fast_open = true;
  if (g.tcpMultiPath) obj.tcp_multi_path = true;
  if (g.disableTcpKeepAlive) obj.disable_tcp_keep_alive = true;
  if (g.tcpKeepAlive) obj.tcp_keep_alive = String(g.tcpKeepAlive).trim();
  if (g.tcpKeepAliveInterval)
    obj.tcp_keep_alive_interval = String(g.tcpKeepAliveInterval).trim();
  if (g.udpFragment) obj.udp_fragment = true;
  if (g.domainResolver)
    obj.domain_resolver = dnsRef(String(g.domainResolver).trim());
  if (g.networkStrategy)
    obj.network_strategy = String(g.networkStrategy).trim();
  const netTypes = lines(g.networkType);
  if (netTypes.length) obj.network_type = netTypes;
  const fbNetTypes = lines(g.fallbackNetworkType);
  if (fbNetTypes.length) obj.fallback_network_type = fbNetTypes;
  if (g.fallbackDelay) obj.fallback_delay = String(g.fallbackDelay).trim();
  return obj;
}

export function sources(c) {
  const map = new Map();
  for (const r of c.rules.filter((x) => x.enabled && x.type === "ruleset"))
    for (const f of r.sources) map.set(fileTag(f), f);
  return [...map].map(([tag, f]) => ({ tag, ...f }));
}

export function customRules(rule, client) {
  try {
    const text = String(rule.values || "").trim();
    if (!text) throw Error("请填写配置内容");
    if (CLIENTS[client].ext === "json") {
      const parsed = parseJsonc(text),
        items = Array.isArray(parsed) ? parsed : [parsed];
      if (
        !items.length ||
        items.some(
          (item) => !item || typeof item !== "object" || Array.isArray(item),
        )
      )
        throw Error("JSON 规则须为规则对象或对象数组");
      return items;
    }
    const parsed = client === "mihomo" ? YAML.parse(text) : text;
    const items = Array.isArray(parsed)
      ? parsed
      : typeof parsed === "string"
        ? text.includes("\n")
          ? text.split(/\r?\n/)
          : [parsed]
        : [];
    if (!items.length || items.some((item) => typeof item !== "string"))
      throw Error("规则须为原生规则行或 YAML 字符串列表");
    const rules = items
      .map((item) => item.trim())
      .filter((item) => item && !/^[#;]/.test(item));
    if (
      !rules.length ||
      rules.some(
        (item) =>
          !item.includes(",") || /[\r\n]/.test(item) || item.startsWith("["),
      )
    )
      throw Error(
        "请填写包含匹配类型、匹配值和策略的规则行；完整配置段请使用页面底部的自定义配置",
      );
    return rules;
  } catch (error) {
    throw Error(
      rule.name && rule.name !== "自定义配置"
        ? "自定义规则「" + rule.name + "」：" + error.message
        : error.message,
    );
  }
}
