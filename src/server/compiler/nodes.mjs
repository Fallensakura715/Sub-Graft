import YAML from "yaml";
import { parseXrayNodes } from "../xray.mjs";
import { SINGBOX_REMOVED_OUTBOUND_TYPES, parseIni } from "./shared.mjs";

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
