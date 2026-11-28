import YAML from "yaml";
import { parseXrayNodes } from "../xray.mjs";
import { parseIni } from "./shared.mjs";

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
      (n) => !["direct", "block", "dns", "selector", "urltest"].includes(n.type),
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

export function clashToSingbox(nodes) {
  return nodes.map((n) => {
    const base = { tag: n.name, server: n.server, server_port: +n.port };
    if (
      ![
        "ss",
        "trojan",
        "vmess",
        "vless",
        "socks5",
        "http",
        "hysteria2",
      ].includes(n.type)
    )
      throw Error(
        "兼容适配器暂不支持 " + n.type + "，请导入原生 sing-box JSON",
      );
    if (
      n.plugin ||
      n.smux ||
      n["h2-opts"] ||
      n["http-opts"] ||
      n["ws-opts"]?.["early-data-header-name"]
    )
      throw Error("节点 " + n.name + " 包含未适配的传输参数，请导入原生节点");
    let o;
    if (n.type === "ss")
      o = {
        ...base,
        type: "shadowsocks",
        method: n.cipher,
        password: n.password,
      };
    else if (["socks5", "http"].includes(n.type))
      o = {
        ...base,
        type: n.type === "socks5" ? "socks" : "http",
        ...(n.username ? { username: n.username, password: n.password } : {}),
        ...(n.type === "socks5" ? { version: "5" } : {}),
      };
    else if (["trojan", "hysteria2"].includes(n.type))
      o = { ...base, type: n.type, password: n.password };
    else
      o = {
        ...base,
        type: n.type,
        uuid: n.uuid,
        ...(n.type === "vmess"
          ? { security: n.cipher || "auto", alter_id: +n.alterId || 0 }
          : n.flow
            ? { flow: n.flow }
            : {}),
      };
    if (n.tls || ["trojan", "hysteria2"].includes(n.type)) {
      o.tls = {
        enabled: true,
        server_name: n.servername || n.sni || n.server,
        insecure: !!n["skip-cert-verify"],
      };
      if (n.alpn) o.tls.alpn = n.alpn;
      if (n["client-fingerprint"])
        o.tls.utls = { enabled: true, fingerprint: n["client-fingerprint"] };
      if (n["reality-opts"])
        o.tls.reality = {
          enabled: true,
          public_key: n["reality-opts"]["public-key"],
          short_id: n["reality-opts"]["short-id"] || "",
        };
    }
    if (n.network) {
      if (n.network === "ws")
        o.transport = {
          type: "ws",
          path: n["ws-opts"]?.path || "/",
          headers: n["ws-opts"]?.headers || {},
        };
      else if (n.network === "grpc")
        o.transport = {
          type: "grpc",
          service_name: n["grpc-opts"]?.["grpc-service-name"] || "",
        };
      else if (n.network !== "tcp")
        throw Error("未适配的传输类型：" + n.network);
    }
    if (n.type === "hysteria2" && n.obfs)
      o.obfs = { type: n.obfs, password: n["obfs-password"] };
    return o;
  });
}
