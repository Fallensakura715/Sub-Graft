import YAML from "yaml";
import { parseXrayNodes } from "../xray.js";
import { SINGBOX_REMOVED_OUTBOUND_TYPES, parseIni } from "./shared.js";

export function parseNodes(text, client) {
  if (client === "xray") return parseXrayNodes(text);
  if (client === "mihomo") {
    const v = YAML.parse(text);
    const nodes = Array.isArray(v) ? v : v?.proxies;
    if (!Array.isArray(nodes) || !nodes.length)
      throw Error("未返回有效的 Clash proxies 节点");
    return nodes.map((n) => {
      if (!n.name || !n.type || !n.server)
        throw Error("节点缺少 name/type/server");
      return n;
    });
  }
  if (client === "singbox") {
    const v = JSON.parse(text);
    const nodes = (Array.isArray(v) ? v : v?.outbounds)?.filter(
      (n) => !SINGBOX_REMOVED_OUTBOUND_TYPES.has(n?.type) && !["direct", "selector", "urltest"].includes(n?.type),
    );
    if (!nodes?.length) throw Error("未返回有效的 sing-box 出站");
    return nodes.map((n) => {
      if (!n.tag || !n.type) throw Error("节点缺少 tag/type");
      return n;
    });
  }
  const ini = parseIni(text),
    q = client === "quantumultx";
  const entries = ini[q ? "server_local" : "Proxy"] || ini[""] || [];
  const result = entries
    .filter((s) => s.includes("="))
    .map((s) => {
      const name = q
        ? s.match(/(?:^|,)\s*tag\s*=\s*([^,]+)/)?.[1]
        : s.split("=")[0].trim();
      if (!name) throw Error("无法识别节点名称");
      return { name, _native: s };
    });
  if (!result.length) throw Error("没有解析到节点");
  return result;
}

function nodeIdentity(node) {
  const { _subId, _subIds, ...clean } = node;
  return JSON.stringify(clean, (_key, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  });
}

function renameNode(node, name, client) {
  const renamed = node.tag === undefined ? { ...node, name } : { ...node, tag: name };
  if (node._native) {
    renamed._native = client === "quantumultx"
      ? node._native.replace(/((?:^|,)\s*tag\s*=\s*)[^,]+/, (_part, prefix) => prefix + name)
      : node._native.replace(/^[^=]+/, () => name);
  }
  return renamed;
}

export function mergeNodes(client, entries, reserved = []) {
  const nodes = new Map();
  const sourceNames = new Map(entries.map(({ id, name }) => [id, name]));
  for (const { id, nodes: values } of entries) {
    for (const value of values || []) {
      const key = nodeIdentity(value);
      const existing = nodes.get(key);
      const ids = new Set([...(existing?._subIds || []), ...(value._subIds || []), id].filter(Boolean));
      nodes.set(key, { ...(existing || value), _subIds: [...ids] });
    }
  }
  const counts = new Map();
  const occupied = new Set(reserved);
  for (const { tag, name } of nodes.values()) {
    const label = tag || name;
    counts.set(label, 1 + (counts.get(label) || 0));
  }
  const used = new Set(occupied);
  for (const [name, count] of counts) if (count === 1 && !occupied.has(name)) used.add(name);
  return [...nodes.values()].map((node) => {
    const name = node.tag || node.name;
    if (counts.get(name) === 1 && !occupied.has(name)) return node;
    const source = sourceNames.get(node._subIds[0]) || "手工节点";
    const base = name + " " + source.replace(/[=,\r\n]/g, " ").trim();
    let label = base;
    for (let suffix = 2; used.has(label); suffix++) label = base + " " + suffix;
    used.add(label);
    return renameNode(node, label, client);
  });
}
