import { dialerOf, isClashProxy, singboxNodeWriter, withDialer } from "./node-links.js";
import YAML from "yaml";
import { parseJsonc } from "./jsonc.js";
import { getLocale, tx } from "../i18n.js";
import { clashNodeNameAffixes, clashNodeNameMode } from "../model/clash-node-names.js";
import {
  CLIENTS,
  SUBSCRIPTION_MANUAL_ID,
  excludesSubscriptionNodes,
  isEntryEnabled,
  isSingboxClient,
  onlyManualNodes,
  stripNodeMeta,
  usesRemoteSubscriptions,
} from "../model.js";
import { parseXrayNodes } from "../xray.js";
import { clashSubscriptions } from "./clash.js";
import { formatIniRemoteProxyLine, iniRemoteSubscriptions } from "./ios.js";
import {
  SINGBOX_ENDPOINT_TYPES,
  SINGBOX_REMOVED_OUTBOUND_TYPES,
  isSingboxEndpointNode,
  parseIni,
} from "./shared.js";

// Validate the token boundaries only. Keep the original line (including quoted
// commas, spaces and escapes) for lossless native export.
function isIniNode(value) {
  if (/^(?:direct|reject(?:-[\w-]+)?)$/i.test(value)) return true;
  let quoted = false;
  let field = 0;
  let start = 0;
  for (let i = 0; i <= value.length; i++) {
    const ch = value[i];
    if (quoted && ch === "\\") {
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (!quoted && (ch === "," || i === value.length)) {
      const token = value.slice(start, i).trim();
      if (field === 0 && !/^[a-z][\w-]*$/i.test(token)) return false;
      if (field === 1 && (!token || /\s/.test(token) && !/^".+"$/.test(token))) return false;
      start = i + 1;
      field++;
    }
  }
  return !quoted && field >= 2;
}

export function parseNodes(text, client, locale = getLocale()) {
  if (client === "xray") return parseXrayNodes(text, locale);
  if (client === "clash") {
    const v = YAML.parse(text);
    const nodes = Array.isArray(v)
      ? v
      : v?.proxies ?? (isClashProxy(v) ? [v] : null);
    if (!Array.isArray(nodes) || !nodes.length)
      throw Error(tx("未返回有效的 Clash proxies 节点", "No valid Clash proxies nodes returned", locale));
    return nodes.map((n) => {
      if (!isClashProxy(n))
        throw Error(tx("节点缺少 name/type/server", "Node is missing name, type, or server", locale));
      return n;
    });
  }
  if (isSingboxClient(client)) {
    const v = parseJsonc(text, locale);
    const markEndpoint = (n, force = false) =>
      n && typeof n === "object" && (force || SINGBOX_ENDPOINT_TYPES.has(n.type))
        ? { ...n, _singboxEndpoint: true }
        : n;
    let list = null;
    if (Array.isArray(v)) {
      list = v.map((n) => markEndpoint(n, false));
    } else if (v && typeof v === "object") {
      const hasOutbounds = Array.isArray(v.outbounds);
      const hasEndpoints = Array.isArray(v.endpoints);
      if (hasOutbounds || hasEndpoints) {
        list = [
          ...(hasOutbounds ? v.outbounds.map((n) => markEndpoint(n, false)) : []),
          ...(hasEndpoints ? v.endpoints.map((n) => markEndpoint(n, true)) : []),
        ];
      } else if (v.type && v.tag) {
        list = [markEndpoint(v, false)];
      }
    }
    const nodes = list?.filter(
      (n) => !SINGBOX_REMOVED_OUTBOUND_TYPES.has(n?.type) && !["direct", "selector", "urltest"].includes(n?.type),
    );
    if (!nodes?.length)
      throw Error(tx("未返回有效的 sing-box 出站", "No valid sing-box outbounds returned", locale));
    return nodes.map((n) => {
      if (!n.tag || !n.type)
        throw Error(tx("节点缺少 tag/type", "Node is missing tag or type", locale));
      return n;
    });
  }
  const trimmed = String(text || "").trim();
  const noNodesMsg = tx("没有解析到节点", "No nodes could be parsed", locale);
  if (!trimmed) throw Error(noNodesMsg);
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let isJson = false;
    try {
      JSON.parse(trimmed);
      isJson = true;
    } catch {}
    if (isJson) throw Error(noNodesMsg);
  }
  const ini = parseIni(trimmed, locale),
    q = client === "quantumultx";
  const sectionKey = Object.keys(ini).find(
    (k) => k.toLowerCase() === (q ? "server_local" : "proxy"),
  );
  const hasOtherSections = Object.keys(ini).some((k) => k !== "");
  if (!sectionKey && hasOtherSections) throw Error(noNodesMsg);
  const entries = sectionKey ? ini[sectionKey] : ini[""] || [];
  if (!entries.length) throw Error(noNodesMsg);
  const invalidFormatMsg = tx("节点格式无效", "Invalid node format", locale);
  const result = entries.map((s) => {
    const eq = s.indexOf("=");
    if (eq <= 0) throw Error(invalidFormatMsg);
    if (q) {
      const head = /^[a-zA-Z][a-zA-Z0-9_-]*\s*=\s*[^,\s][^,]*,/.exec(s);
      const name = head && iniNodeOption(s, "tag")?.value;
      if (!name) throw Error(tx("无法识别节点名称", "Unable to identify node name", locale));
      return { name, _native: s };
    }
    const name = s.slice(0, eq).trim();
    const rhs = s.slice(eq + 1).trim();
    if (
      !name ||
      /^[a-z][\w+.-]*:\/\//i.test(name) ||
      /:\s*https?:\/\//i.test(name) ||
      !isIniNode(rhs)
    ) {
      throw Error(invalidFormatMsg);
    }
    return { name, _native: s };
  });
  if (!result.length) throw Error(noNodesMsg);
  return result;
}

function stableStringify(value, skipMeta = false) {
  if (value && typeof value === "object" && typeof value.toJSON === "function") {
    value = value.toJSON();
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    let out = "[";
    for (let i = 0; i < value.length; i++) {
      if (i > 0) out += ",";
      const elem = value[i];
      out +=
        elem === undefined || typeof elem === "function" || typeof elem === "symbol"
          ? "null"
          : stableStringify(elem, false);
    }
    return out + "]";
  }
  const keys = Object.keys(value).sort();
  let out = "{";
  let first = true;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (skipMeta && (k === "_subId" || k === "_subIds")) continue;
    const v = value[k];
    if (v === undefined || typeof v === "function" || typeof v === "symbol") continue;
    if (!first) out += ",";
    first = false;
    out += JSON.stringify(k) + ":" + stableStringify(v, false);
  }
  return out + "}";
}

function renameNode(node, name, client) {
  const renamed = node.tag === undefined ? { ...node, name } : { ...node, tag: name };
  if (node._native) {
    renamed._native = client === "quantumultx"
      ? iniNodeOption(node._native, "tag")?.write(name) ?? node._native
      : name + node._native.slice(node.name.length);
  }
  return renamed;
}

// Only incoming nodes may be renamed. Resolve the new batch's dialer edges
// first: two identically spelled leaves can belong to different relay chains.
export function manualNodeAdditions(client, config, manual, incoming) {
  const label = (node) => node?.tag || node?.name;
  const records = new Map();
  const byName = new Map();
  for (const node of incoming) {
    const name = label(node);
    if (typeof name !== "string" || !name.trim()) throw Error(tx("节点缺少名称", "Node has no name"));
    if (CLIENTS[client].ext === "conf" && (typeof node._native !== "string" || !node._native.trim())) {
      throw Error(tx("节点格式无效", "Invalid node format"));
    }
    const key = stableStringify(node, true);
    if (records.has(key)) continue;
    const record = { node, name };
    records.set(key, record);
    byName.set(name, byName.has(name) ? null : record);
  }

  const occupied = new Set(["DIRECT", "REJECT", ...(config.groups || []).map((g) => g.name)]);
  if (client === "xray") occupied.add("dns-out");
  for (const endpoint of config.nativeBase?.endpoints || []) occupied.add(endpoint.tag);
  const existing = new Map();
  const aliases = new Map();
  const owned = new Set(manual);
  const write = isSingboxClient(client) && singboxFileWriter(config, manual);
  function remember(map, candidate, original) {
    map.set(stableStringify(candidate, true), original);
    // Re-importing the displayed file must not add a literal duplicate of
    // the existing automatically bound DIRECT edge.
    if (write && candidate._clashDirect) map.set(stableStringify(write(candidate)), original);
  }
  for (const node of config.nodes || []) {
    const name = label(node);
    occupied.add(name);
    if (typeof name !== "string") continue;
    if (byName.has(name)) remember(existing, node, node);
    // Match a previous numeric rename on retry, but never conflate two
    // different names explicitly present together in the source file.
    const base = name.replace(/ \[#(?:[2-9]|[1-9]\d+)\]$/, "");
    if (base !== name && byName.has(base) && !byName.has(name) && owned.has(node)) {
      remember(aliases, renameNode(node, base, client), node);
    }
  }

  // Resolve dependencies before their users, even for reverse-order chains.
  // The final array below keeps the original input order.
  const ready = [];
  for (const r of records.values()) {
    r.pending = 0;
    if (client === "shadowrocket") r.option = iniNodeOption(r.node._native, "underlying-proxy");
    const refs = [r.option?.value || dialerOf(client, r.node)];
    if (client === "xray") refs.push(r.node.proxySettings?.tag);
    if (client === "singbox-lx" && r.node.type === "chain" && Array.isArray(r.node.outbounds)) {
      r.hops = r.node.outbounds;
    }
    for (const ref of [...refs, ...(r.hops || [])]) {
      const parent = byName.get(ref);
      if (parent === null) throw Error(tx("同一来源有多个同名拨号目标", "Ambiguous dialer in source"));
      if (!parent) continue;
      (parent.users ??= []).push(r);
      r.pending++;
    }
    if (!r.pending) ready.push(r);
  }
  const resolve = (name) => label(byName.get(name)?.output) || name;
  const nextSuffix = new Map();
  for (const r of ready) {
    let node = withDialer(client, r.node, resolve(dialerOf(client, r.node)));
    if (r.option) node = { ...node, _native: r.option.write(resolve(r.option.value)) };
    if (r.hops) node = { ...node, outbounds: r.hops.map(resolve) };
    if (client === "xray" && node.proxySettings?.tag) {
      node = { ...node, proxySettings: { ...node.proxySettings, tag: resolve(node.proxySettings.tag) } };
    }
    const key = stableStringify(node, true);
    const same = existing.get(key) || (occupied.has(r.name) && aliases.get(key));
    if (same) {
      r.output = same;
      // A subscription-only match also needs explicit manual membership.
      r.add = !owned.has(same);
    } else {
      let name = r.name;
      if (occupied.has(name)) {
        let suffix = nextSuffix.get(name) || 2;
        do { name = r.name + " [#" + suffix++ + "]"; } while (occupied.has(name) || byName.has(name));
        nextSuffix.set(r.name, suffix);
        node = renameNode(node, name, client);
      }
      occupied.add(name);
      r.output = node;
      r.add = true;
    }
    for (const user of r.users || []) if (--user.pending === 0) ready.push(user);
  }
  if (ready.length !== records.size) throw Error(tx("节点拨号引用存在循环", "Circular node dialer reference"));
  return [...records.values()].filter((r) => r.add).map((r) => r.output);
}

// Skip quoted commas so a tag or dialer-looking string inside a password
// is never read or rewritten as an option. Keep whitespace and quotes.
export function iniNodeOption(line, key) {
  if (typeof line !== "string") return;
  let start = 0;
  let quoted = false;
  for (let i = 0; i <= line.length; i++) {
    if (quoted && line[i] === "\\") i++;
    else if (line[i] === '"') quoted = !quoted;
    else if (!quoted && (line[i] === "," || i === line.length)) {
      const field = line.slice(start, i);
      const eq = field.indexOf("=");
      if (start && eq > 0 && field.slice(0, eq).trim().toLowerCase() === key) {
        const raw = field.slice(eq + 1).trim();
        const wrapped = raw.startsWith('"') && raw.endsWith('"');
        const value = wrapped ? raw.slice(1, -1) : raw;
        const at = start + field.indexOf(raw, eq + 1) + Number(wrapped);
        return { value, wrapped, write: (next) => line.slice(0, at) + next + line.slice(at + value.length) };
      }
      start = i + 1;
    }
  }
}

export function mergeNodes(client, entries, reserved = [], config = {}) {
  const { remoteProviders } = config;
  const sourceNames = new Map(entries.map(({ id, name }) => [id, name]));
  // Resolve per source before deduplication. Intern from the end of each chain
  // so an arbitrarily deep chain costs linear space and no JS recursion.
  const records = [];
  for (const { id, nodes } of entries) {
    const local = new Map();
    const start = records.length;
    for (const node of nodes || []) {
      const name = node.tag || node.name;
      const record = { id, node, identity: stableStringify(node, true) };
      records.push(record);
      if (!local.has(name)) local.set(name, record);
      else if (local.get(name)?.identity !== record.identity) local.set(name, null);
    }
    for (let i = start; i < records.length; i++) {
      const record = records[i];
      const ref = dialerOf(client, record.node);
      // Disabled Xray outbounds are still editable, but their edges are not active.
      if (!ref || !isEntryEnabled(config, "nodes", record.node, i)) continue;
      record.parent = local.get(ref);
      if (record.parent === null) throw Error(tx("同一来源有多个同名拨号目标：" + ref, "Ambiguous dialer in source: " + ref));
    }
  }
  const keys = new Map();
  for (const root of records) {
    const chain = [];
    for (let r = root; r && !r.key; r = r.parent) {
      if (r.visiting) throw Error(tx("节点拨号引用存在循环", "Circular node dialer reference"));
      r.visiting = true;
      chain.push(r);
    }
    while (chain.length) {
      const r = chain.pop();
      const key = (r.parent?.key || 0) + ":" + r.identity;
      if (!keys.has(key)) keys.set(key, keys.size + 1);
      r.key = keys.get(key);
    }
  }
  const nodes = new Map();
  for (const { key, id, node, parent } of records) {
    if (!nodes.has(key)) nodes.set(key, { node, parent, ids: new Set() });
    const { ids } = nodes.get(key);
    for (const source of [...(node._subIds || []), id]) if (source) ids.add(source);
  }
  const counts = new Map();
  const occupied = new Set(reserved);
  for (const record of nodes.values()) {
    record.node = { ...record.node, _subIds: [...record.ids] };
    const { tag, name } = record.node;
    const label = tag || name;
    counts.set(label, 1 + (counts.get(label) || 0));
  }
  const byNode = new Map();
  const unchanged = new Map();
  let finalCounts = counts;
  if (client === "clash" && remoteProviders && Object.keys(remoteProviders).length) {
    const providerOption = (id) => Object.hasOwn(remoteProviders, id) ? remoteProviders[id] : undefined;
    const enabledSources = new Map();
    const subscriptionCounts = new Map();
    for (const { node } of nodes.values()) {
      const ids = node._subIds;
      if (ids.includes(SUBSCRIPTION_MANUAL_ID)) continue;
      const id = ids.find((id) => providerOption(id)?.enabled !== false);
      if (id === undefined) continue;
      enabledSources.set(node, id);
      const name = node.tag || node.name;
      subscriptionCounts.set(name, (subscriptionCounts.get(name) || 0) + 1);
    }
    finalCounts = new Map();
    for (const { node } of nodes.values()) {
      const original = node.tag || node.name;
      const id = enabledSources.get(node);
      const option = id === undefined ? undefined : providerOption(id);
      const mode = clashNodeNameMode(option);
      let preferred = original;
      if (mode === "all" || (mode === "duplicates" && subscriptionCounts.get(original) > 1)) {
        const { prefix, suffix } = clashNodeNameAffixes(option, sourceNames.get(id), id);
        preferred = prefix + original + suffix;
      }
      if (preferred !== original) byNode.set(node, preferred);
      else unchanged.set(original, (unchanged.get(original) || 0) + 1);
      finalCounts.set(preferred, (finalCounts.get(preferred) || 0) + 1);
    }
  }
  const used = new Set(occupied);
  // A generated name must never displace an otherwise unique unchanged node.
  for (const [name, count] of finalCounts) {
    if (!occupied.has(name) && (count === 1 || unchanged.get(name) === 1)) used.add(name);
  }
  const nextSuffix = new Map();
  for (const record of nodes.values()) {
    const node = record.node;
    const name = node.tag || node.name;
    const preferred = byNode.get(node) ?? name;
    if (!occupied.has(preferred) && (
      finalCounts.get(preferred) === 1 || (preferred === name && unchanged.get(name) === 1)
    )) {
      if (preferred !== name) record.node = renameNode(node, preferred, client);
      continue;
    }
    const source = sourceNames.get(node._subIds[0]) || "手工节点";
    const base = preferred !== name ? preferred : name + " " + source.replace(/[=,\r\n]/g, " ").trim();
    let label = base;
    let suffix = nextSuffix.get(base) ?? 2;
    while (used.has(label)) label = base + " " + suffix++;
    nextSuffix.set(base, suffix);
    used.add(label);
    record.node = renameNode(node, label, client);
  }
  return [...nodes.values()].map(({ node, parent }) => {
    if (!parent) return node;
    const target = nodes.get(parent.key).node;
    return withDialer(client, node, target.tag || target.name);
  });
}

function iniNodeLines(list) {
  return (list || [])
    .map((n) => (typeof n === "string" ? n : n._native || n.raw || n.line || ""))
    .filter(Boolean);
}

export function singboxFileWriter(config, nodes) {
  const groups = (config?.groups || [])
    .filter((g, i) => isEntryEnabled(config, "groups", g, i))
    .map((g) => ({ type: g.type, tag: g.name }));
  return singboxNodeWriter(nodes, groups, config?.nativeBase?.endpoints);
}

export function formatNodeFile(
  client,
  config,
  subscriptions = [],
  { nodes = [], manualNodes = [], index, locale = getLocale() } = {},
) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error(tx("未知客户端", "Unknown client", locale));
  const hasIndex = index !== undefined && index !== null;
  if (usesRemoteSubscriptions(client, config)) {
    const allSubs = (subscriptions || [])
      .filter((sub) => sub?.url)
      .map(({ id, name, url }) => ({
        id,
        name,
        url: String(url).replaceAll(",", "%2C"),
      }));
    const targetSub = hasIndex ? subscriptions?.[index] : null;
    const targetId = targetSub?.url ? targetSub.id : null;
    const localNodes = hasIndex ? [] : (manualNodes || []).map(stripNodeMeta);

    if (client === "clash") {
      const allProviders = clashSubscriptions(
        allSubs,
        config?.groups || [],
        config?.remoteProviders,
      );
      const providers = hasIndex
        ? allProviders.filter((entry) => entry.id === targetId)
        : allProviders.filter((entry) => entry.enabled);
      const doc = {};
      if (localNodes.length) doc.proxies = localNodes;
      if (providers.length) {
        doc["proxy-providers"] = Object.fromEntries(
          providers.map(({ tag, provider }) => [tag, provider]),
        );
      }
      return {
        mode: "remote",
        text: Object.keys(doc).length ? YAML.stringify(doc) : "",
        remoteCount: providers.length,
        localCount: localNodes.length,
      };
    }

    const { remoteProxies: allRemote } = iniRemoteSubscriptions(
      allSubs,
      client,
      config?.groups || [],
      localNodes,
      config?.remoteProviders,
      locale,
    );
    const remoteProxies = hasIndex
      ? allRemote.filter((entry) => entry.id === targetId)
      : allRemote;
    const localLines = iniNodeLines(localNodes);
    const parts = [];
    if (client === "quantumultx") {
      if (localLines.length) parts.push("[server_local]\n" + localLines.join("\n"));
      if (remoteProxies.length) {
        parts.push(
          "[server_remote]\n" +
            remoteProxies.map((entry) => formatIniRemoteProxyLine(entry, client, locale)).join("\n"),
        );
      }
    } else {
      if (localLines.length) parts.push("[Proxy]\n" + localLines.join("\n"));
      if (remoteProxies.length) {
        parts.push(
          "[Remote Proxy]\n" +
            remoteProxies.map((entry) => formatIniRemoteProxyLine(entry, client, locale)).join("\n"),
        );
      }
    }
    return {
      mode: "remote",
      text: parts.join("\n\n"),
      remoteCount: remoteProxies.length,
      localCount: localLines.length,
    };
  }

  if (!hasIndex && excludesSubscriptionNodes(client, config)) {
    const manualList = (manualNodes?.length ? manualNodes : onlyManualNodes(nodes)).map(stripNodeMeta);
    const linesList = iniNodeLines(manualList);
    return {
      mode: "manual",
      text: linesList.length ? "[Proxy]\n" + linesList.join("\n") : "",
      remoteCount: 0,
      localCount: manualList.length,
    };
  }

  const rawNodes = nodes || [];
  let writeNode = stripNodeMeta;
  if (isSingboxClient(client)) writeNode = singboxFileWriter(config, rawNodes);
  const cleanNodes = rawNodes.map(writeNode);
  let text = "";
  if (client === "clash") {
    text = YAML.stringify({ proxies: cleanNodes });
  } else if (isSingboxClient(client)) {
    const outbounds = [];
    const endpoints = [];
    for (let idx = 0; idx < rawNodes.length; idx++) {
      if (isSingboxEndpointNode(rawNodes[idx])) endpoints.push(cleanNodes[idx]);
      else outbounds.push(cleanNodes[idx]);
    }
    text = JSON.stringify(
      endpoints.length ? { outbounds, endpoints } : { outbounds },
      null,
      2,
    );
  } else if (client === "xray") {
    text = JSON.stringify({ outbounds: cleanNodes }, null, 2);
  } else {
    const linesList = iniNodeLines(cleanNodes);
    if (linesList.length) {
      text =
        (client === "quantumultx" ? "[server_local]\n" : "[Proxy]\n") +
        linesList.join("\n");
    }
  }
  return {
    mode: "inline",
    text,
    remoteCount: 0,
    localCount: cleanNodes.length,
  };
}
