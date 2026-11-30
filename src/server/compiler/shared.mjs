import YAML from "yaml";
import {
  CLIENTS,
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
  fileTag,
  lines,
} from "../../shared/model.js";
import {
  configSectionHasKey,
  configSectionKeys,
  isObjectConfig,
  sharedSectionSubkeys,
} from "../../shared/config-schema.js";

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

export const fullConfigSections = new Set([
  "templates",
  "subscriptions",
  "settings",
  "preview",
]);

export function sectionError(section, message) {
  const err = new Error(message);
  err.section = section;
  return err;
}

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

export function stripJsonComments(text) {
  const s = String(text ?? "");
  let out = "";
  let i = 0;
  let inString = false;
  let escaped = false;
  while (i < s.length) {
    const ch = s[i];
    const next = s[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      let closed = false;
      while (i < s.length) {
        if (s[i] === "*" && s[i + 1] === "/") {
          i += 2;
          closed = true;
          break;
        }
        if (s[i] === "\n" || s[i] === "\r") out += s[i];
        i++;
      }
      if (!closed) throw new SyntaxError("未闭合的块注释 /*");
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function parseJsonc(text) {
  return JSON.parse(stripJsonComments(text));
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

export function parseIni(text) {
  const result = {};
  let key = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || /^[#;]/.test(s)) continue;
    const m = s.match(/^\[([^\]]+)\]$/);
    if (m) {
      key = m[1];
      result[key] ??= [];
    } else (result[key] ??= []).push(s);
  }
  return result;
}

export function parseIniWithComments(text) {
  const result = {};
  let key = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (!s) continue;
    const m = !/^[#;]/.test(s) && s.match(/^\[([^\]]+)\]$/);
    if (m) {
      key = m[1];
      result[key] ??= [];
    } else (result[key] ??= []).push(s);
  }
  return result;
}

export function validateConf(text) {
  for (const [index, raw] of String(text).split(/\r?\n/).entries()) {
    const lineStr = raw.trim();
    if (lineStr.startsWith("[") && !/^\[[^\[\]]+\]$/.test(lineStr))
      throw Error("CONF 第 " + (index + 1) + " 行的配置段标题无效");
  }
  const sections = parseIni(text),
    names = Object.keys(sections);
  if (!String(text).trim() || !names.some(Boolean) || names.includes(""))
    throw Error("CONF 配置需使用 [section] 标题和对应的配置内容");
  return sections;
}

const iniKeyOf = (lineStr) =>
  lineStr.match(/^([\w.-]+)\s*=/)?.[1]?.trim().toLowerCase() || "";

function mergeIniSectionLines(existingLines, incomingLines, sectionName) {
  const secKey = String(sectionName || "").toLowerCase();
  const merged = [...existingLines];
  const keyIndex = new Map();
  const existingKeyCounts = new Map();
  const exactSet = new Set();

  for (let idx = 0; idx < merged.length; idx++) {
    const s = merged[idx].trim();
    if (!s || /^[#;]/.test(s)) continue;
    exactSet.add(s);
    const k = iniKeyOf(s);
    if (k) {
      if (!keyIndex.has(k)) keyIndex.set(k, idx);
      existingKeyCounts.set(k, (existingKeyCounts.get(k) || 0) + 1);
    }
  }

  const incomingKeyCounts = new Map();
  for (const raw of incomingLines) {
    const s = raw.trim();
    if (!s || /^[#;]/.test(s)) continue;
    const k = iniKeyOf(s);
    if (k) incomingKeyCounts.set(k, (incomingKeyCounts.get(k) || 0) + 1);
  }

  const isRepeatable = (k) =>
    secKey === "policy" ||
    secKey === "server_local" ||
    (secKey === "dns" && k === "server") ||
    (incomingKeyCounts.get(k) || 0) > 1 ||
    (existingKeyCounts.get(k) || 0) > 1;

  for (const raw of incomingLines) {
    const s = raw.trim();
    if (!s) continue;
    if (/^[#;]/.test(s)) {
      merged.push(s);
      continue;
    }
    const k = iniKeyOf(s);
    if (!k || isRepeatable(k)) {
      if (!exactSet.has(s)) {
        exactSet.add(s);
        merged.push(s);
      }
      continue;
    }
    const idx = keyIndex.get(k);
    if (idx !== undefined) {
      exactSet.delete(merged[idx].trim());
      merged[idx] = s;
      exactSet.add(s);
    } else {
      keyIndex.set(k, merged.length);
      exactSet.add(s);
      merged.push(s);
    }
  }

  return merged;
}

export function mergeIni(base, extra) {
  const sections = parseIniWithComments(base);
  const keyMap = new Map(
    Object.keys(sections).map((name) => [name.toLowerCase(), name]),
  );
  for (const [k, values] of Object.entries(validateConf(extra))) {
    const lower = k.toLowerCase();
    const targetKey = keyMap.get(lower) ?? k;
    if (!keyMap.has(lower)) {
      keyMap.set(lower, targetKey);
      sections[targetKey] = [];
    }
    sections[targetKey] = mergeIniSectionLines(
      sections[targetKey],
      values,
      targetKey,
    );
  }
  return (
    Object.entries(sections)
      .map(([k, v]) => (k ? "[" + k + "]\n" : "") + v.join("\n"))
      .join("\n\n") + "\n"
  );
}

export function mergeLegacyQuantumultX(
  base,
  generated,
  replaceSections = [
    "general",
    "dns",
    "filter_local",
    "filter_remote",
    "policy",
    "server_local",
    "rewrite_local",
    "mitm",
  ],
) {
  const baseSections = parseIni(base),
    generatedSections = parseIniWithComments(generated),
    replaceSet = new Set(replaceSections.map((s) => String(s).toLowerCase())),
    generatedKeys = new Set(
      Object.keys(generatedSections).map((n) => n.toLowerCase()),
    ),
    entries = new Map();
  for (const [name, values] of Object.entries(baseSections)) {
    const key = name.toLowerCase();
    if (replaceSet.has(key) && !generatedKeys.has(key)) continue;
    entries.set(key, { name, values });
  }
  for (const [name, values] of Object.entries(generatedSections)) {
    const key = name.toLowerCase(),
      old = entries.get(key);
    if (old && !replaceSet.has(key)) {
      entries.set(key, {
        name: old.name,
        values: mergeIniSectionLines(old.values, values, old.name),
      });
    } else {
      entries.set(key, { name: old?.name || name, values });
    }
  }
  return (
    [...entries.values()]
      .map(({ name, values }) => (name ? "[" + name + "]\n" : "") + values.join("\n"))
      .join("\n\n") + "\n"
  );
}

export function deepMerge(a, b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (["__proto__", "prototype", "constructor"].includes(k))
      throw Error("高级配置包含无效字段");
    out[k] =
      v && typeof v === "object" && !Array.isArray(v)
        ? deepMerge(a?.[k] || {}, v)
        : v;
  }
  return out;
}

export function createDisabledComments() {
  return {
    arrays: new Map(),
    maps: new Map(),
    extensions: new Map(),
  };
}

export function addArrayComment(comments, pathKey, index, block) {
  if (!comments || !block) return;
  let slots = comments.arrays.get(pathKey);
  if (!slots) {
    slots = new Map();
    comments.arrays.set(pathKey, slots);
  }
  let list = slots.get(index);
  if (!list) {
    list = [];
    slots.set(index, list);
  }
  list.push(String(block).trimEnd());
}

export function shiftArrayComments(comments, pathKey, delta) {
  if (!comments || !delta) return;
  const slots = comments.arrays.get(pathKey);
  if (!slots || !slots.size) return;
  const next = new Map();
  for (const [idx, list] of slots) {
    next.set(idx + delta, list);
  }
  comments.arrays.set(pathKey, next);
}

export function addMapComment(comments, pathKey, block) {
  if (!comments || !block) return;
  let list = comments.maps.get(pathKey);
  if (!list) {
    list = [];
    comments.maps.set(pathKey, list);
  }
  list.push(String(block).trimEnd());
}

export function addExtensionComment(comments, section, block) {
  if (!comments || !block) return;
  const trimmed = String(block).trim();
  if (!trimmed) return;
  let list = comments.extensions.get(section);
  if (!list) {
    list = [];
    comments.extensions.set(section, list);
  }
  list.push(trimmed);
}

export function commentOutLines(text, prefix = "# ") {
  return String(text ?? "")
    .trimEnd()
    .split(/\r?\n/)
    .map((l) => prefix + l)
    .join("\n");
}

function hasApplicableComments(obj, comments, sectionFilter) {
  if (!comments) return false;
  const rootKeys = new Set(Object.keys(obj || {}));
  for (const [pathKey, slots] of comments.arrays) {
    if (!slots.size) continue;
    const rootKey = pathKey.split(".")[0];
    if (rootKeys.has(rootKey)) return true;
  }
  for (const [pathKey, list] of comments.maps) {
    if (!list.length) continue;
    const rootKey = pathKey.split(".")[0];
    if (rootKeys.has(rootKey)) return true;
  }
  if (sectionFilter) {
    if ((comments.extensions.get(sectionFilter) || []).length) return true;
  } else {
    for (const list of comments.extensions.values()) {
      if (list.length) return true;
    }
  }
  return false;
}

export function stringifyJsonWithComments(
  obj,
  comments,
  { client, sectionFilter } = {},
) {
  if (!hasApplicableComments(obj, comments, sectionFilter)) {
    return JSON.stringify(obj, null, 2);
  }

  const sectionExtBuckets = new Map();
  const leftoverExtBlocks = [];
  const extEntries = sectionFilter
    ? [[sectionFilter, comments.extensions.get(sectionFilter) || []]]
    : [...comments.extensions.entries()];
  const rootKeys = Object.keys(obj || {});
  for (const [sec, blocks] of extEntries) {
    if (!blocks?.length) continue;
    let anchorKey = null;
    if (client) {
      const secKeys = configSectionKeys(client, sec);
      for (let idx = rootKeys.length - 1; idx >= 0; idx--) {
        if (secKeys.includes(rootKeys[idx])) {
          anchorKey = rootKeys[idx];
          break;
        }
      }
    }
    if (anchorKey) {
      const bucket = sectionExtBuckets.get(anchorKey) || [];
      bucket.push(...blocks);
      sectionExtBuckets.set(anchorKey, bucket);
    } else {
      leftoverExtBlocks.push(...blocks);
    }
  }

  const pushCommentedBlock = (linesOut, block, childPad) => {
    for (const rawLine of String(block).trimEnd().split(/\r?\n/)) {
      linesOut.push(childPad + "// " + rawLine);
    }
  };

  function renderNode(value, path, indent) {
    if (value === null || typeof value !== "object") {
      return JSON.stringify(value);
    }
    const pad = " ".repeat(indent);
    const childPad = " ".repeat(indent + 2);
    const pathKey = path.join(".");

    if (Array.isArray(value)) {
      const slotMap = comments.arrays.get(pathKey);
      if (!slotMap || !slotMap.size) {
        if (!value.length) return "[]";
        const items = value.map(
          (item, idx) =>
            childPad +
            renderNode(item, [...path, idx], indent + 2) +
            (idx < value.length - 1 ? "," : ""),
        );
        return "[\n" + items.join("\n") + "\n" + pad + "]";
      }
      const linesOut = [];
      for (let idx = 0; idx <= value.length; idx++) {
        if (slotMap.has(idx)) {
          for (const block of slotMap.get(idx)) {
            pushCommentedBlock(linesOut, block, childPad);
          }
        }
        if (idx < value.length) {
          const rendered = renderNode(value[idx], [...path, idx], indent + 2);
          linesOut.push(
            childPad + rendered + (idx < value.length - 1 ? "," : ""),
          );
        }
      }
      return "[\n" + linesOut.join("\n") + "\n" + pad + "]";
    }

    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    const mapBlocks = comments.maps.get(pathKey) || [];
    const trailingBlocks =
      path.length === 0 ? [...mapBlocks, ...leftoverExtBlocks] : mapBlocks;
    if (!entries.length && !trailingBlocks.length) return "{}";

    const linesOut = [];
    for (let idx = 0; idx < entries.length; idx++) {
      const [k, v] = entries[idx];
      const rendered = renderNode(v, [...path, k], indent + 2);
      linesOut.push(
        childPad +
          JSON.stringify(k) +
          ": " +
          rendered +
          (idx < entries.length - 1 ? "," : ""),
      );
      if (path.length === 0 && sectionExtBuckets.has(k)) {
        for (const block of sectionExtBuckets.get(k)) {
          pushCommentedBlock(linesOut, block, childPad);
        }
      }
    }
    for (const block of trailingBlocks) {
      pushCommentedBlock(linesOut, block, childPad);
    }
    return "{\n" + linesOut.join("\n") + "\n" + pad + "}";
  }

  return renderNode(obj, [], 0);
}

export function stringifyYamlWithComments(
  obj,
  comments,
  { client, sectionFilter } = {},
) {
  if (!hasApplicableComments(obj, comments, sectionFilter)) {
    return YAML.stringify(obj, { lineWidth: 0 });
  }
  const doc = new YAML.Document(obj);
  const toComment = (block) =>
    String(block)
      .trimEnd()
      .split(/\r?\n/)
      .map((l) => " " + l)
      .join("\n");
  const appendComment = (existing, added) =>
    existing ? existing + "\n" + added : added;

  for (const [pathKey, slotMap] of comments.arrays) {
    if (!slotMap.size) continue;
    const seq = doc.getIn(pathKey.split("."), true);
    if (!seq || !YAML.isSeq(seq)) continue;
    for (const [idx, blocks] of [...slotMap.entries()].sort(
      (a, b) => a[0] - b[0],
    )) {
      const text = blocks.map(toComment).join("\n");
      if (idx < seq.items.length) {
        seq.items[idx].commentBefore = appendComment(
          seq.items[idx].commentBefore,
          text,
        );
      } else {
        seq.comment = appendComment(seq.comment, text);
      }
    }
  }

  for (const [pathKey, blocks] of comments.maps) {
    if (!blocks.length) continue;
    const mapNode = doc.getIn(pathKey.split("."), true);
    if (!mapNode || !YAML.isMap(mapNode)) continue;
    mapNode.comment = appendComment(
      mapNode.comment,
      blocks.map(toComment).join("\n"),
    );
  }

  const extEntries = sectionFilter
    ? [[sectionFilter, comments.extensions.get(sectionFilter) || []]]
    : [...comments.extensions.entries()];
  const pairs = YAML.isMap(doc.contents) ? doc.contents.items : [];
  for (const [sec, blocks] of extEntries) {
    if (!blocks?.length) continue;
    const text = blocks.map(toComment).join("\n");
    let targetIdx = -1;
    if (client) {
      const secKeys = configSectionKeys(client, sec);
      for (let idx = pairs.length - 1; idx >= 0; idx--) {
        if (secKeys.includes(String(pairs[idx].key?.value ?? ""))) {
          targetIdx = idx;
          break;
        }
      }
    }
    if (targetIdx >= 0 && targetIdx + 1 < pairs.length) {
      const nextKey = pairs[targetIdx + 1].key;
      nextKey.commentBefore = appendComment(nextKey.commentBefore, text);
    } else {
      doc.comment = appendComment(doc.comment, text);
    }
  }

  return doc.toString({ lineWidth: 0 });
}

export function validateConfigText(client, text) {
  try {
    if (isObjectConfig(client)) {
      const parsed = client === "mihomo" ? YAML.parse(text) : parseJsonc(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw Error("完整配置的顶层必须是对象");
    } else validateConf(text);
    return { errors: [] };
  } catch (error) {
    return { errors: [error.message] };
  }
}

export function parseConfigSection(client, section, text) {
  const errors = validateConfigText(client, text).errors;
  if (errors.length) throw sectionError(section, errors[0]);
  const parsed =
    client === "mihomo"
      ? YAML.parse(text)
      : isObjectConfig(client)
        ? parseJsonc(text)
        : parseIni(text);
  if (!fullConfigSections.has(section)) {
    for (const key of Object.keys(parsed)) {
      if (!configSectionHasKey(client, section, key))
        throw sectionError(section, "此部分不包含配置字段：" + key);
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
      if (
        subkeys &&
        parsed[key] &&
        typeof parsed[key] === "object" &&
        !Array.isArray(parsed[key])
      ) {
        for (const sub of Object.keys(parsed[key]))
          if (!subkeys.includes(sub))
            throw sectionError(
              section,
              "此部分不包含配置字段：" + key + "." + sub,
            );
      }
    }
  }
  return isObjectConfig(client) ? deepMerge({}, parsed) : parsed;
}

export function validateConfigSection(client, section, text) {
  try {
    parseConfigSection(client, section, text);
    return { errors: [] };
  } catch (error) {
    return { errors: [error.message] };
  }
}

function filterSectionWarnings(result, section) {
  if (!Array.isArray(result.warningDetails)) {
    return { warnings: [], warningDetails: [] };
  }
  const warningDetails = result.warningDetails.filter(
    (item) => item?.section === section,
  );
  return {
    warnings: warningDetails.map((item) => item.message),
    warningDetails,
  };
}

export function extractConfigSection(result, client, section) {
  if (fullConfigSections.has(section)) return result;
  const scopedWarnings = filterSectionWarnings(result, section);
  if (result.errors?.length) return { ...result, ...scopedWarnings };
  const comments = result._disabledComments;
  if (result.config) {
    const config = {};
    for (const [key, value] of Object.entries(result.config)) {
      if (!configSectionHasKey(client, section, key)) continue;
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
      if (
        subkeys &&
        value &&
        typeof value === "object" &&
        !Array.isArray(value)
      ) {
        const filtered = Object.fromEntries(
          Object.entries(value).filter(([sub]) => subkeys.includes(sub)),
        );
        if (Object.keys(filtered).length) config[key] = filtered;
      } else {
        config[key] = value;
      }
    }
    if (!Object.keys(config).length) {
      const extBlocks = comments?.extensions?.get(section) || [];
      if (!extBlocks.length)
        return { ...result, ...scopedWarnings, config, text: "" };
      const prefix = client === "mihomo" ? "# " : "// ";
      const text =
        extBlocks.map((b) => commentOutLines(b, prefix)).join("\n") + "\n";
      return { ...result, ...scopedWarnings, config, text };
    }
    const text =
      client === "mihomo"
        ? stringifyYamlWithComments(config, comments, {
            client,
            sectionFilter: section,
          })
        : stringifyJsonWithComments(config, comments, {
            client,
            sectionFilter: section,
          });
    return { ...result, ...scopedWarnings, config, text };
  }
  const sections = parseIniWithComments(result.text);
  const text = Object.entries(sections)
    .filter(([name]) => configSectionHasKey(client, section, name))
    .map(
      ([name, values]) => (name ? "[" + name + "]\n" : "") + values.join("\n"),
    )
    .join("\n\n");
  return { ...result, ...scopedWarnings, text: text ? text + "\n" : "" };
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
