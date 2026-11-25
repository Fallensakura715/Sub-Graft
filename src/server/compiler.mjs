import { normalizeList, inlineList } from "./rule-adapter.mjs";
import YAML from "yaml";
import {
  CLIENTS,
  lines,
  fileTag,
  compatible,
  inferBehavior,
  activeClientConfig,
  migrateLegacySingboxInbounds,
} from "../shared/model.js";
import {
  configSectionHasKey,
  isObjectConfig,
  sharedSectionSubkeys,
} from "../shared/config-schema.js";
import { isXrayNode, parseXrayNodes, xrayConfig } from "./xray.mjs";
const ruleMap = {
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
const optInt = (value) => {
  if (value === "" || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && Number.isInteger(n) ? n : undefined;
};
function parseHostsMap(text) {
  const entries = {};
  for (const raw of String(text || "").split(/\r?\n/)) {
    const item = raw.trim();
    if (!item || /^[#;]/.test(item)) continue;
    const match = /^([^\s=:]+)\s*(?:=|:|\s+)\s*(.+)$/.exec(item);
    if (!match) continue;
    const [, host, target] = match;
    const values = target.split(",").map((v) => v.trim()).filter(Boolean);
    if (values.length === 1) entries[host] = values[0];
    else if (values.length > 1) entries[host] = values;
  }
  return Object.keys(entries).length ? entries : null;
}
const line = (v, label = "字段") => {
  v = String(v ?? "");
  if (/[\r\n]/.test(v)) throw Error(label + "不能包含换行");
  return v;
};
const atom = (v, label) => {
  v = line(v, label);
  if (/[=,]/.test(v)) throw Error(label + "不能包含逗号或等号");
  return v;
};
const unique = (x) => [...new Set(x)];
export function validateConfigText(client, text) {
  try {
    if (isObjectConfig(client)) {
      const parsed = client === "mihomo" ? YAML.parse(text) : JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw Error("完整配置的顶层必须是对象");
    } else validateConf(text);
    return { errors: [] };
  } catch (error) {
    return { errors: [error.message] };
  }
}
const fullConfigSections = new Set(["templates", "subscriptions", "settings", "preview"]);
export function parseConfigSection(client, section, text) {
  const errors = validateConfigText(client, text).errors;
  if (errors.length) throw Error(errors[0]);
  const parsed = client === "mihomo" ? YAML.parse(text) : isObjectConfig(client) ? JSON.parse(text) : parseIni(text);
  if (!fullConfigSections.has(section)) {
    for (const key of Object.keys(parsed)) {
      if (!configSectionHasKey(client, section, key))
        throw Error("此部分不包含配置字段：" + key);
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
      if (
        subkeys &&
        parsed[key] &&
        typeof parsed[key] === "object" &&
        !Array.isArray(parsed[key])
      ) {
        for (const sub of Object.keys(parsed[key]))
          if (!subkeys.includes(sub))
            throw Error("此部分不包含配置字段：" + key + "." + sub);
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
export function extractConfigSection(result, client, section) {
  if (result.errors?.length || fullConfigSections.has(section)) return result;
  if (result.config) {
    const config = {};
    for (const [key, value] of Object.entries(result.config)) {
      if (!configSectionHasKey(client, section, key)) continue;
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
      if (subkeys && value && typeof value === "object" && !Array.isArray(value)) {
        const filtered = Object.fromEntries(
          Object.entries(value).filter(([sub]) => subkeys.includes(sub)),
        );
        if (Object.keys(filtered).length) config[key] = filtered;
      } else {
        config[key] = value;
      }
    }
    if (!Object.keys(config).length) return { ...result, config, text: "" };
    const text = client === "mihomo" ? YAML.stringify(config) : JSON.stringify(config, null, 2);
    return { ...result, config, text };
  }
  const sections = parseIni(result.text);
  const text = Object.entries(sections)
    .filter(([name]) => configSectionHasKey(client, section, name))
    .map(([name, values]) => (name ? "[" + name + "]\n" : "") + values.join("\n"))
    .join("\n\n");
  return { ...result, text: text ? text + "\n" : "" };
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
export function customRules(rule, client) {
  try {
    const text = String(rule.values || "").trim();
    if (!text) throw Error("请填写配置内容");
    if (CLIENTS[client].ext === "json") {
      const parsed = JSON.parse(text), items = Array.isArray(parsed) ? parsed : [parsed];
      if (!items.length || items.some(item => !item || typeof item !== "object" || Array.isArray(item)))
        throw Error("JSON 规则须为规则对象或对象数组");
      return items;
    }
    const parsed = client === "mihomo" ? YAML.parse(text) : text;
    const items = Array.isArray(parsed) ? parsed : typeof parsed === "string" ? (text.includes("\n") ? text.split(/\r?\n/) : [parsed]) : [];
    if (!items.length || items.some(item => typeof item !== "string"))
      throw Error("规则须为原生规则行或 YAML 字符串列表");
    const rules = items.map(item => item.trim()).filter(item => item && !/^[#;]/.test(item));
    if (!rules.length || rules.some(item => !item.includes(",") || /[\r\n]/.test(item) || item.startsWith("[")))
      throw Error("请填写包含匹配类型、匹配值和策略的规则行；完整配置段请使用页面底部的自定义配置");
    return rules;
  } catch (error) {
    throw Error(rule.name && rule.name !== "自定义配置" ? "自定义规则「" + rule.name + "」：" + error.message : error.message);
  }
}
export function validateConf(text) {
  for (const [index, raw] of String(text).split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (line.startsWith("[") && !/^\[[^\[\]]+\]$/.test(line))
      throw Error("CONF 第 " + (index + 1) + " 行的配置段标题无效");
  }
  const sections = parseIni(text), names = Object.keys(sections);
  if (!String(text).trim() || !names.some(Boolean) || names.includes(""))
    throw Error("CONF 配置需使用 [section] 标题和对应的配置内容");
  return sections;
}
export function validate(c, client, mode) {
  const errors = [],
    warnings = [];
  if (!c.templateId) errors.push("请先选择现成模板或创建自定义模板。");
  if (mode === "full" && client !== "xray" && !c.nodes?.length)
    errors.push("完整配置需要先获取或导入节点。");
  const groups = c.groups.map((g) => g.name),
    balancerTags = (c.balancers || []).map((b) => String(b.tag || "").trim()),
    nodeNames = c.nodes.map((n) => n.name || n.tag),
    names =
      client === "xray"
        ? unique(["PROXY", "DIRECT", "REJECT", "dns-out", ...balancerTags.filter(Boolean), ...nodeNames.filter(Boolean)])
        : [...groups, "DIRECT", "REJECT"];
  if (groups.some((x) => !x.trim()) || new Set(groups).size !== groups.length)
    errors.push("策略组名称不能为空或重复");
  if (groups.some((x) => ["DIRECT", "REJECT"].includes(x)))
    errors.push("DIRECT / REJECT 是保留策略");
  if (
    new Set(nodeNames).size !== nodeNames.length ||
    (client !== "xray" && nodeNames.some((n) => names.includes(n)))
  )
    errors.push("节点名称重复或与策略组冲突");
  if (client === "xray") {
    if (balancerTags.some((x) => !x) || new Set(balancerTags).size !== balancerTags.length)
      errors.push("负载均衡器标签不能为空或重复");
    for (const b of c.balancers || [])
      if (!lines(b.selector).length) errors.push("负载均衡器 " + (b.tag || "未命名") + " 缺少出站前缀");
    if (c.inbound?.socks) {
      const sp = +c.inbound.socksPort;
      if (!Number.isInteger(sp) || sp < 1 || sp > 65535) errors.push("SOCKS 端口必须是 1–65535");
    }
    if (c.inbound?.http) {
      const hp = +c.inbound.httpPort;
      if (!Number.isInteger(hp) || hp < 1 || hp > 65535) errors.push("HTTP 端口必须是 1–65535");
    }
    if (c.inbound?.dnsInbound) {
      const dp = +c.inbound.dnsPort;
      if (!Number.isInteger(dp) || dp < 1 || dp > 65535) errors.push("DNS 入站端口必须是 1–65535");
    }
    const xrayInTags = [];
    if (c.inbound?.socks) xrayInTags.push(String(c.inbound.socksTag || "socks-in").trim());
    if (c.inbound?.http) xrayInTags.push(String(c.inbound.httpTag || "http-in").trim());
    if (c.inbound?.tun) xrayInTags.push(String(c.inbound.tunTag || "tun-in").trim());
    if (c.inbound?.dnsInbound) xrayInTags.push(String(c.inbound.dnsTag || "dns-in").trim());
    for (const item of c.extraInbounds || []) {
      if (item.type === "custom") {
        try {
          const parsed = JSON.parse(String(item.values || "").trim());
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
            errors.push("自定义入站须为 JSON 对象");
          else if (parsed.tag) xrayInTags.push(String(parsed.tag).trim());
        } catch (err) {
          errors.push("自定义入站 JSON 无效：" + err.message);
        }
        continue;
      }
      const tag = String(item.tag || "").trim();
      if (!tag) errors.push("Xray 入站标签不能为空");
      else xrayInTags.push(tag);
      const p = +item.port;
      if (!Number.isInteger(p) || p < 1 || p > 65535)
        errors.push("入站 " + (tag || item.type) + " 端口必须是 1–65535");
    }
    if (xrayInTags.some((t) => !t) || new Set(xrayInTags).size !== xrayInTags.length)
      errors.push("Xray 入站标签不能为空或重复");
  }
  if (!names.includes(c.final)) errors.push("兜底策略不存在：" + c.final);
  for (const g of c.groups)
    for (const m of g.members || [])
      if (!names.includes(m) && !nodeNames.includes(m))
        errors.push("策略组 " + g.name + " 的成员不存在：" + m);
  const visiting = new Set(),
    done = new Set();
  function visit(name) {
    if (visiting.has(name)) {
      errors.push("策略组循环引用：" + name);
      return;
    }
    if (done.has(name)) return;
    visiting.add(name);
    for (const m of c.groups.find((g) => g.name === name)?.members || [])
      if (groups.includes(m)) visit(m);
    visiting.delete(name);
    done.add(name);
  }
  groups.forEach(visit);
  for (const r of c.rules.filter((r) => r.enabled)) {
    if (r.type === "custom") {
      try { customRules(r, client); } catch (error) { errors.push(error.message); }
      continue;
    }
    if (!names.includes(r.policy))
      errors.push("规则「" + r.name + "」的策略不存在");
    if (r.type === "ruleset" && !r.sources.length)
      errors.push("规则「" + r.name + "」尚未选择规则集");
    if (r.type === "native" && !r.nativeRule)
      errors.push("原生规则「" + r.name + "」缺少客户端规则对象");
    if (!["ruleset", "native"].includes(r.type) && !lines(r.values).length)
      errors.push("规则「" + r.name + "」缺少匹配值");
    if (!["ruleset", "native"].includes(r.type) && !ruleMap[r.type])
      errors.push("未知规则类型：" + r.type);
    for (const f of r.sources || []) {
      if (!compatible(f, client))
        errors.push(f.path + " 不适用于 " + CLIENTS[client].name);
      try {
        if (new URL(f.url).protocol !== "https:")
          errors.push("规则集地址须使用 HTTPS");
      } catch {
        errors.push("规则集 URL 无效");
      }
      if (
        client === "mihomo" &&
        f.ext === "mrs" &&
        (f.behavior || inferBehavior(f.path)) === "classical"
      )
        errors.push("MRS 必须指定 domain 或 ipcidr 类型：" + f.path);
    }
    if (
      r.type === "port" &&
      lines(r.values).some((x) => !/^\d+(?:-\d+)?$/.test(x) || x.split("-").some((p) => +p < 1 || +p > 65535))
    )
      errors.push("端口规则每行填写一个 1–65535 的整数");
    if (r.type === "process_name" && !["mihomo", "singbox"].includes(client))
      errors.push("当前客户端不支持可视化进程规则");
  }
  if (
    client === "mihomo" &&
    c.inbound?.mixed &&
    (!Number.isInteger(+c.inbound.port) ||
      +c.inbound.port < 1 ||
      +c.inbound.port > 65535)
  )
    errors.push("Mixed 端口必须是 1–65535");
  if (client === "mihomo") {
    for (const [k, label] of [["httpPort", "HTTP"], ["socksPort", "SOCKS5"], ["redirPort", "Redir"], ["tproxyPort", "TProxy"]]) {
      const val = c.inbound?.[k];
      if (val !== "" && val !== undefined && val !== null) {
        const port = +val;
        if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push(label + " 端口必须是 1–65535");
      }
    }
    const listenerNames = [];
    for (const item of c.listeners || []) {
      if (item.type === "custom") {
        try {
          const parsed = YAML.parse(String(item.values || "").trim());
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
            errors.push("自定义监听入站须为 YAML 对象");
          else if (parsed.name) listenerNames.push(String(parsed.name).trim());
        } catch (err) {
          errors.push("自定义监听入站 YAML 无效：" + err.message);
        }
        continue;
      }
      const name = String(item.name || "").trim();
      if (!name) errors.push("监听入站名称不能为空");
      else listenerNames.push(name);
      const port = +item.port;
      if (!Number.isInteger(port) || port < 1 || port > 65535)
        errors.push("监听入站 " + (name || item.type) + " 端口必须是 1–65535");
      if (item.type === "tunnel" && !String(item.target || "").trim())
        errors.push("Tunnel 入站 " + (name || "") + " 缺少转发目标 target");
    }
    if (new Set(listenerNames).size !== listenerNames.length)
      errors.push("监听入站名称不能重复");
  }
  if (client === "singbox") {
    const sbInbounds = Array.isArray(c.inbounds)
      ? c.inbounds
      : migrateLegacySingboxInbounds(c.inbound || {});
    const sbTags = [];
    for (const item of sbInbounds) {
      if (item.type === "custom") {
        try {
          const parsed = JSON.parse(String(item.values || "").trim());
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
            errors.push("自定义入站须为 JSON 对象");
          else {
            if (parsed.type === "tun" && "stack" in parsed)
              errors.push("请删除自定义 TUN 入站中的 stack，1.15 模板不输出该字段");
            if (parsed.tag) sbTags.push(String(parsed.tag).trim());
          }
        } catch (err) {
          errors.push("自定义入站 JSON 无效：" + err.message);
        }
        continue;
      }
      const tag = String(item.tag || "").trim();
      if (!tag) errors.push("入站标签不能为空");
      else sbTags.push(tag);
      if (item.type !== "tun") {
        const port = +item.port;
        if (!Number.isInteger(port) || port < 1 || port > 65535)
          errors.push("入站 " + (tag || item.type) + " 端口必须是 1–65535");
      }
    }
    if (new Set(sbTags).size !== sbTags.length)
      errors.push("入站标签不能重复");
  }
  if (c.panel?.enabled && client !== "xray" && !c.panel.secret)
    warnings.push("面板 token 为空，请限制为本机访问或填写 token。");
  if (client === "singbox") {
    const tags = c.dns.servers.map((s) => s.tag);
    if (
      !tags.length ||
      tags.some((x) => !x) ||
      new Set(tags).size !== tags.length
    )
      errors.push("DNS 服务器标签不能为空或重复");
    if (!tags.includes(c.dns.final)) errors.push("DNS 默认服务器不存在");
    for (const s of c.dns.servers) {
      if (s.type === "fakeip" && !s.inet4 && !s.inet6)
        errors.push("FakeIP 至少填写一个地址段");
      if (!["fakeip", "local", "hosts", "dhcp"].includes(s.type) && !s.server)
        errors.push("DNS 服务器 " + s.tag + " 缺少地址");
      if (s.resolver && (!tags.includes(s.resolver) || s.resolver === s.tag))
        errors.push("DNS 解析器不存在或引用自身：" + s.tag);
      if (s.detour && !names.includes(s.detour))
        errors.push("DNS detour 策略不存在：" + s.detour);
    }
    for (const r of c.dns.rules) {
      if (r.type === "custom") {
        try { customRules(r, client); } catch (error) { errors.push(error.message); }
        continue;
      }
      if (r.action !== "reject" && !tags.includes(r.server))
        errors.push("DNS 规则的目标服务器不存在");
      if (!lines(r.values).length) errors.push("DNS 规则缺少匹配内容");
    }
    if (
      c.dns.servers.some((s) => s.type === "fakeip") &&
      !c.dns.rules.some(
        (r) => c.dns.servers.find((s) => s.tag === r.server)?.type === "fakeip",
      )
    )
      warnings.push("FakeIP 服务器尚未被 DNS 规则引用。");
  }
  if (c.mitm?.enabled) {
    if (!lines(c.mitm.hostname).length) errors.push("MITM 主机名不能为空");
    if (!c.mitm.p12 || !c.mitm.passphrase)
      warnings.push("MITM 证书未完整填写，请在客户端生成、配置并信任证书。");
  }
  if (!isObjectConfig(client) && sources(c).length)
    warnings.push(
      "在线规则集已按当前顺序展开到本地规则；更新仓库后请重新生成配置。",
    );
  if (client === "singbox" && !names.includes(c.ruleDownload || "PROXY"))
    errors.push("规则下载策略不存在");
  if (mode === "template")
    warnings.push("无订阅节点的基础模板：生成完整配置前需填充节点。");
  warnings.push(...(c.nodeWarnings || []));
  return { errors: unique(errors), warnings: unique(warnings) };
}
const members = (g, c) =>
  unique([
    ...(g.includeNodes ? c.nodes.map((n) => n.name || n.tag) : []),
    ...(g.members || []),
  ]);
export function sources(c) {
  const map = new Map();
  for (const r of c.rules.filter((x) => x.enabled && x.type === "ruleset"))
    for (const f of r.sources) map.set(fileTag(f), f);
  return [...map].map(([tag, f]) => ({ tag, ...f }));
}
export function compile(
  c,
  client,
  { mode = "template", resolvedRules = {} } = {},
) {
  if (!CLIENTS[client]) throw Error("未知客户端");
  c = activeClientConfig(c);
  if (mode === "template") {
    c.nodes = [];
    c.nodeWarnings = [];
  }
  const report = validate(c, client, mode);
  if (report.errors.length)
    return { ...report, text: "", extension: CLIENTS[client].ext };
  try {
    let config, text;
    if (client === "mihomo") config = mihomoConfig(c);
    else if (client === "singbox") config = singboxConfig(c);
    else if (client === "xray") config = xrayConfig(c, { customRules });
    else text = iniConfig(c, client, resolvedRules);
    if (config) {
      for (const fragment of [...Object.values(c.nativeExtensions || {}), ...Object.values(c.nativeExtensionEntries || {}).flat().map((entry) => entry.values)].filter(
        (v) => String(v || "").trim(),
      )) {
        const extra =
          client === "mihomo" ? YAML.parse(fragment) : JSON.parse(fragment);
        if (!extra || typeof extra !== "object" || Array.isArray(extra))
          throw Error("各配置页的原生扩展必须是对象片段");
        config = deepMerge(config, extra);
      }
      if (c.advanced.trim()) {
        const extra =
          client === "mihomo" ? YAML.parse(c.advanced) : JSON.parse(c.advanced);
        if (!extra || typeof extra !== "object" || Array.isArray(extra))
          throw Error("高级配置必须是对象");
        config = deepMerge(config, extra);
      }
      for (const [section, value] of Object.entries(c.sectionOverrides || {})) {
        const extra = parseConfigSection(client, section, value);
        if (fullConfigSections.has(section)) config = extra;
        else {
          for (const key of Object.keys(config)) {
            if (!configSectionHasKey(client, section, key)) continue;
            const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
            if (subkeys && config[key] && typeof config[key] === "object" && !Array.isArray(config[key])) {
              for (const sub of subkeys) delete config[key][sub];
              if (!Object.keys(config[key]).length) delete config[key];
            } else {
              delete config[key];
            }
          }
          for (const [key, val] of Object.entries(extra)) {
            const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
            if (subkeys && val && typeof val === "object" && !Array.isArray(val)) {
              config[key] = { ...(config[key] || {}), ...val };
            } else {
              config[key] = val;
            }
          }
        }
      }
      if (client === "xray") {
        const tags = (config.outbounds || []).map(node => node?.tag).filter(Boolean);
        if (new Set(tags).size !== tags.length) throw Error("Xray 出站标签重复");
        if (mode === "full" && !(config.outbounds || []).some(isXrayNode))
          throw Error("完整配置需要先导入 Xray 节点或添加代理出站。");
      }
      if (
        client === "singbox" &&
        config.inbounds?.some((i) => i.type === "tun" && "stack" in i)
      )
        throw Error("请删除高级配置中的 TUN stack，1.15 模板不输出该字段");
      text =
        client === "mihomo"
          ? YAML.stringify(config, { lineWidth: 0 })
          : JSON.stringify(config, null, 2) + "\n";
    } else {
      if (client === "quantumultx" && c.nativeIni)
        text = overlayIni(c.nativeIni, text);
      for (const fragment of [...Object.values(c.nativeExtensions || {}), ...Object.values(c.nativeExtensionEntries || {}).flat().map((entry) => entry.values)].filter(
        (v) => String(v || "").trim(),
      ))
        text = mergeIni(text, fragment);
      if (c.advanced.trim()) text = mergeIni(text, c.advanced);
      for (const [section, value] of Object.entries(c.sectionOverrides || {})) {
        const extra = parseConfigSection(client, section, value);
        const sections = fullConfigSections.has(section) ? {} : Object.fromEntries(Object.entries(parseIni(text)).filter(([name]) => !configSectionHasKey(client, section, name)));
        Object.assign(sections, extra);
        text = Object.entries(sections).map(([name, values]) => "[" + name + "]\n" + values.join("\n")).join("\n\n") + "\n";
      }
    }
    if (mode === "template" && client === "mihomo")
      text = "# 无订阅节点的基础模板\n" + text;
    return { ...report, text, extension: CLIENTS[client].ext, config };
  } catch (e) {
    return {
      ...report,
      errors: [e.message],
      text: "",
      extension: CLIENTS[client].ext,
    };
  }
}
function mihomo(c) {
  const d = c.dns,
    i = c.inbound,
    p = c.panel,
    g = c.general || {};
  const providers = Object.fromEntries(
    sources(c).map((f) => [
      f.tag,
      {
        type: "http",
        behavior: f.behavior || inferBehavior(f.path),
        url: f.url,
        path: "./rules/" + f.tag + "." + f.ext,
        format:
          f.ext === "mrs"
            ? "mrs"
            : ["yaml", "yml"].includes(f.ext)
              ? "yaml"
              : "text",
        interval: 86400,
      },
    ]),
  );
  const rules = [];
  for (const r of c.rules.filter((r) => r.enabled)) {
    if (r.type === "custom") continue;
    if (r.type === "ruleset")
      for (const f of r.sources)
        rules.push("RULE-SET," + fileTag(f) + "," + r.policy);
    else
      for (const v of lines(r.values))
        rules.push(
          (r.type === "ip_cidr" && v.includes(":")
            ? "IP-CIDR6"
            : ruleMap[r.type]) +
            "," +
            v +
            "," +
            r.policy +
            (r.type === "ip_cidr" ? ",no-resolve" : ""),
        );
  }
  rules.push("MATCH," + c.final);
  const logLevel = c.logLevel === "warn" ? "warning" : c.logLevel;
  const out = {
    "allow-lan": i.allowLan,
    "bind-address": i.listen,
    mode: g.mode || "rule",
    "log-level": logLevel,
    ipv6: c.ipv6,
    ...(g.findProcessMode && g.findProcessMode !== "strict"
      ? { "find-process-mode": g.findProcessMode }
      : {}),
    ...(g.unifiedDelay ? { "unified-delay": true } : {}),
    ...(g.tcpConcurrent ? { "tcp-concurrent": true } : {}),
    ...(g.globalClientFingerprint
      ? { "global-client-fingerprint": g.globalClientFingerprint }
      : {}),
    ...(g.globalUa ? { "global-ua": g.globalUa } : {}),
    ...(g.interfaceName ? { "interface-name": g.interfaceName } : {}),
    ...(optInt(g.routingMark) !== undefined
      ? { "routing-mark": optInt(g.routingMark) }
      : {}),
    ...(optInt(g.keepAliveIdle) !== undefined
      ? { "keep-alive-idle": optInt(g.keepAliveIdle) }
      : {}),
    ...(optInt(g.keepAliveInterval) !== undefined
      ? { "keep-alive-interval": optInt(g.keepAliveInterval) }
      : {}),
    ...(g.disableKeepAlive ? { "disable-keep-alive": true } : {}),
    ...(g.etagSupport === false ? { "etag-support": false } : {}),
    profile: {
      "store-selected": g.storeSelected !== false,
      "store-fake-ip": g.storeFakeIp !== false,
    },
    ...(g.geodataMode ? { "geodata-mode": true } : {}),
    ...(g.geodataLoader && g.geodataLoader !== "standard"
      ? { "geodata-loader": g.geodataLoader }
      : {}),
    ...(g.geositeMatcher && g.geositeMatcher !== "succinct"
      ? { "geosite-matcher": g.geositeMatcher }
      : {}),
    ...(g.geoAutoUpdate
      ? {
          "geo-auto-update": true,
          "geo-update-interval": optInt(g.geoUpdateInterval) ?? 24,
        }
      : {}),
    dns: {
      enable: d.enabled,
      listen: d.listen,
      ipv6: d.ipv6 ?? c.ipv6,
      ...(d.preferH3 ? { "prefer-h3": true } : {}),
      ...(d.useHosts === false ? { "use-hosts": false } : {}),
      ...(d.useSystemHosts === false ? { "use-system-hosts": false } : {}),
      "enhanced-mode": d.mode,
      ...(d.cacheAlgorithm && d.cacheAlgorithm !== "lru"
        ? { "cache-algorithm": d.cacheAlgorithm }
        : {}),
      "default-nameserver": lines(d.defaultNameservers),
      nameserver: lines(d.nameservers),
      "proxy-server-nameserver": lines(d.proxyNameservers),
      ...(lines(d.directNameservers).length
        ? { "direct-nameserver": lines(d.directNameservers) }
        : {}),
      ...(d.directNameserverFollowPolicy
        ? { "direct-nameserver-follow-policy": true }
        : {}),
      "respect-rules": d.respectRules,
    },
    proxies: c.nodes.map(({ _native, ...n }) => n),
    "proxy-groups": c.groups.map((grp) => ({
      name: grp.name,
      type: grp.type,
      proxies: members(grp, c),
      ...(grp.type !== "select"
        ? {
            url: grp.url,
            interval: +grp.interval,
            ...(grp.type === "url-test" && optInt(grp.tolerance) !== undefined
              ? { tolerance: optInt(grp.tolerance) }
              : {}),
            ...(grp.type === "load-balance" && grp.strategy
              ? { strategy: grp.strategy }
              : {}),
            ...(optInt(grp.timeout) !== undefined
              ? { timeout: optInt(grp.timeout) }
              : {}),
            ...(grp.lazy === false ? { lazy: false } : {}),
          }
        : {}),
      ...(grp.filter ? { filter: grp.filter } : {}),
      ...(grp.excludeFilter ? { "exclude-filter": grp.excludeFilter } : {}),
      ...(lines(grp.use).length ? { use: lines(grp.use) } : {}),
      ...(grp.hidden ? { hidden: true } : {}),
      ...(grp.disableUdp ? { "disable-udp": true } : {}),
    })),
    "rule-providers": providers,
    rules,
  };
  const geoxUrl = {
    ...(g.geoxGeoip ? { geoip: g.geoxGeoip } : {}),
    ...(g.geoxGeosite ? { geosite: g.geoxGeosite } : {}),
    ...(g.geoxMmdb ? { mmdb: g.geoxMmdb } : {}),
    ...(g.geoxAsn ? { asn: g.geoxAsn } : {}),
  };
  if (Object.keys(geoxUrl).length) out["geox-url"] = geoxUrl;
  if (g.snifferEnable) {
    const parsePorts = (raw) =>
      lines(raw).map((token) => (/^\d+$/.test(token) ? Number(token) : token));
    const sniff = {};
    if (lines(g.snifferHttpPorts).length)
      sniff.HTTP = { ports: parsePorts(g.snifferHttpPorts) };
    if (lines(g.snifferTlsPorts).length)
      sniff.TLS = { ports: parsePorts(g.snifferTlsPorts) };
    if (lines(g.snifferQuicPorts).length)
      sniff.QUIC = { ports: parsePorts(g.snifferQuicPorts) };
    out.sniffer = {
      enable: true,
      "parse-pure-ip": g.snifferParsePureIp !== false,
      "override-destination": Boolean(g.snifferOverrideDestination),
      "force-dns-mapping": g.snifferForceDnsMapping !== false,
      ...(Object.keys(sniff).length ? { sniff } : {}),
      ...(lines(g.snifferForceDomain).length
        ? { "force-domain": lines(g.snifferForceDomain) }
        : {}),
      ...(lines(g.snifferSkipDomain).length
        ? { "skip-domain": lines(g.snifferSkipDomain) }
        : {}),
    };
  }
  if (g.ntpEnable) {
    out.ntp = {
      enable: true,
      server: g.ntpServer || "time.apple.com",
      port: optInt(g.ntpPort) ?? 123,
      interval: optInt(g.ntpInterval) ?? 30,
      ...(g.ntpWriteToSystem ? { "write-to-system": true } : {}),
      ...(g.ntpDialerProxy ? { "dialer-proxy": g.ntpDialerProxy } : {}),
    };
  }
  const hosts = parseHostsMap(d.hosts);
  if (hosts) out.hosts = hosts;
  if (i.mixed) out["mixed-port"] = +i.port;
  if (optInt(i.httpPort) !== undefined) out.port = optInt(i.httpPort);
  if (optInt(i.socksPort) !== undefined) out["socks-port"] = optInt(i.socksPort);
  if (optInt(i.redirPort) !== undefined) out["redir-port"] = optInt(i.redirPort);
  if (optInt(i.tproxyPort) !== undefined)
    out["tproxy-port"] = optInt(i.tproxyPort);
  if (i.inboundTfo) out["inbound-tfo"] = true;
  if (i.inboundMptcp) out["inbound-mptcp"] = true;
  if (i.allowLan) {
    if (lines(i.lanAllowedIps).length)
      out["lan-allowed-ips"] = lines(i.lanAllowedIps);
    if (lines(i.lanDisallowedIps).length)
      out["lan-disallowed-ips"] = lines(i.lanDisallowedIps);
  }
  if (i.username && i.password) {
    out.authentication = [i.username + ":" + i.password];
    if (lines(i.skipAuthPrefixes).length)
      out["skip-auth-prefixes"] = lines(i.skipAuthPrefixes);
  }
  if (d.mode === "fake-ip") {
    out.dns["fake-ip-range"] = d.fakeip;
    if (d.fakeip6) out.dns["fake-ip-range6"] = d.fakeip6;
    if (d.fakeFilterMode && d.fakeFilterMode !== "blacklist")
      out.dns["fake-ip-filter-mode"] = d.fakeFilterMode;
    if (optInt(d.fakeIpTtl) !== undefined)
      out.dns["fake-ip-ttl"] = optInt(d.fakeIpTtl);
    out.dns["fake-ip-filter"] = lines(d.fakeFilter);
  }
  if (lines(d.fallback).length) {
    out.dns.fallback = lines(d.fallback);
    const fbFilter = {};
    if (d.fallbackGeoip === false) fbFilter.geoip = false;
    else if (d.fallbackGeoipCode && d.fallbackGeoipCode !== "CN") {
      fbFilter.geoip = true;
      fbFilter["geoip-code"] = d.fallbackGeoipCode;
    }
    if (lines(d.fallbackGeosite).length)
      fbFilter.geosite = lines(d.fallbackGeosite);
    if (lines(d.fallbackIpcidr).length)
      fbFilter.ipcidr = lines(d.fallbackIpcidr);
    if (lines(d.fallbackDomain).length)
      fbFilter.domain = lines(d.fallbackDomain);
    if (Object.keys(fbFilter).length) out.dns["fallback-filter"] = fbFilter;
  }
  if (d.policies.length)
    out.dns["nameserver-policy"] = Object.fromEntries(
      d.policies.flatMap((r) =>
        lines(r.domains).map((domain) => [domain, lines(r.servers)]),
      ),
    );
  if (i.tun)
    out.tun = {
      enable: true,
      stack: i.stack,
      ...(i.device ? { device: i.device } : {}),
      mtu: +i.mtu,
      ...(lines(i.inet4Address).length
        ? { "inet4-address": lines(i.inet4Address) }
        : {}),
      ...(lines(i.inet6Address).length
        ? { "inet6-address": lines(i.inet6Address) }
        : {}),
      "auto-route": i.autoRoute,
      "strict-route": i.strictRoute,
      "auto-detect-interface": i.autoDetectInterface !== false,
      ...(i.autoRedirect ? { "auto-redirect": true } : {}),
      ...(i.dnsHijack === undefined
        ? { "dns-hijack": ["any:53"] }
        : lines(i.dnsHijack).length
          ? { "dns-hijack": lines(i.dnsHijack) }
          : {}),
      ...(i.endpointIndependentNat
        ? { "endpoint-independent-nat": true }
        : {}),
      ...(i.gso ? { gso: true } : {}),
      ...(lines(i.routeAddress).length
        ? { "route-address": lines(i.routeAddress) }
        : {}),
      ...(lines(i.routeExclude).length
        ? { "route-exclude-address": lines(i.routeExclude) }
        : {}),
      ...(optInt(i.udpTimeout) !== undefined
        ? { "udp-timeout": optInt(i.udpTimeout) }
        : {}),
    };
  if (Array.isArray(c.listeners) && c.listeners.length) {
    out.listeners = c.listeners.map((item) => {
      if (item.type === "custom") return YAML.parse(String(item.values || "").trim());
      const entry = {
        name: String(item.name || "").trim(),
        type: item.type,
        port: +item.port,
        ...(item.listen ? { listen: item.listen } : {}),
      };
      if (["mixed", "socks", "http"].includes(item.type) && item.username && item.password) {
        entry.users = [{ username: item.username, password: item.password }];
      }
      if (["mixed", "socks", "tproxy"].includes(item.type) && item.udp !== false) {
        entry.udp = true;
      }
      if (item.type === "tunnel") {
        entry.target = String(item.target || "").trim();
        const nets = lines(item.network || "tcp,udp");
        if (nets.length) entry.network = nets;
      }
      if (item.proxy) entry.proxy = item.proxy;
      if (item.rule) entry.rule = item.rule;
      return entry;
    });
  }
  if (p.enabled) {
    out["external-controller"] = p.listen;
    out.secret = p.secret;
    if (p.ui) out["external-ui"] = p.ui;
    if (p.uiName) out["external-ui-name"] = p.uiName;
    if (p.url) out["external-ui-url"] = p.url;
    if (p.tlsListen) out["external-controller-tls"] = p.tlsListen;
    if (p.unix) out["external-controller-unix"] = p.unix;
    if (p.dohServer) out["external-doh-server"] = p.dohServer;
    if (lines(p.corsOrigins).length || p.corsPrivateNetwork) {
      out["external-controller-cors"] = {
        ...(lines(p.corsOrigins).length
          ? { "allow-origins": lines(p.corsOrigins) }
          : {}),
        ...(p.corsPrivateNetwork ? { "allow-private-network": true } : {}),
      };
    }
  }
  return out;
}
function mihomoConfig(c) {
  const out = mihomo(c),
    rules = [];
  for (const r of c.rules.filter((r) => r.enabled)) {
    if (r.type === "custom") {
      rules.push(...customRules(r, "mihomo"));
      continue;
    }
    if (r.type === "ruleset") {
      for (const f of r.sources)
        rules.push("RULE-SET," + fileTag(f) + "," + r.policy);
      continue;
    }
    if (r.type === "native") {
      const n = r.nativeRule || {};
      if (n.ip_is_private) {
        for (const value of [
          "10.0.0.0/8",
          "172.16.0.0/12",
          "192.168.0.0/16",
          "fc00::/7",
        ])
          rules.push(
            (value.includes(":") ? "IP-CIDR6" : "IP-CIDR") +
              "," +
              value +
              "," +
              r.policy +
              ",no-resolve",
          );
        continue;
      }
      if (n.type === "logical" && Array.isArray(n.rules)) {
        const terms = n.rules.map((x) => {
          const key = Object.keys(x).find((k) => ruleMap[k]);
          if (!key)
            throw Error("逻辑规则含有无法转换的条件：" + JSON.stringify(x));
          return "(" + ruleMap[key] + "," + lines(x[key]).join(",") + ")";
        });
        rules.push(
          (String(n.mode || "and").toUpperCase() === "OR" ? "OR" : "AND") +
            ",((" +
            terms.join(",") +
            "))," +
            r.policy,
        );
        continue;
      }
      throw Error(
        "无法将 " +
          r.name +
          " 的 sing-box 原生规则转换为 Mihomo；请在分流规则中手动重建。",
      );
    }
    for (const value of lines(r.values)) {
      const kind =
        r.type === "ip_cidr" && value.includes(":")
          ? "IP-CIDR6"
          : ruleMap[r.type];
      if (!kind) throw Error("无法转换规则类型：" + r.type);
      rules.push(
        kind +
          "," +
          value +
          "," +
          r.policy +
          (r.type === "ip_cidr" ? ",no-resolve" : ""),
      );
    }
  }
  rules.push("MATCH," + c.final);
  out.rules = rules;
  return out;
}
function singboxConfig(c) {
  const d = c.dns,
    i = c.inbound,
    p = c.panel,
    base = structuredClone(c.nativeBase || {}),
    groupTypes = new Set(["selector", "urltest"]);
  const nativeOutbounds = base.outbounds || [],
    direct = nativeOutbounds.find((o) => o.type === "direct")?.tag || "DIRECT",
    block = nativeOutbounds.find((o) => o.type === "block")?.tag || "REJECT";
  const groupMap = new Map(
      c.groups.map((g) => [g.nativeTag || g.name, g.name]),
    ),
    dnsMap = new Map(
      d.servers.filter((s) => s.native?.tag).map((s) => [s.native.tag, s.tag]),
    );
  const outboundRef = (tag) =>
    tag === "DIRECT"
      ? direct
      : tag === "REJECT"
        ? block
        : groupMap.get(tag) || tag;
  const dnsRef = (tag) => dnsMap.get(tag) || tag;
  const servers = d.servers.map((s) => {
    const o = structuredClone(s.native || {});
    o.type = s.type;
    o.tag = s.tag;
    if (s.type === "fakeip") {
      delete o.server;
      delete o.server_port;
      delete o.path;
      delete o.domain_resolver;
      delete o.detour;
      delete o.predefined;
      delete o.interface;
      if (s.inet4) o.inet4_range = s.inet4;
      else delete o.inet4_range;
      if (s.inet6) o.inet6_range = s.inet6;
      else delete o.inet6_range;
      return o;
    }
    if (s.type === "local") {
      delete o.server;
      delete o.server_port;
      delete o.path;
      delete o.domain_resolver;
      delete o.detour;
      delete o.predefined;
      delete o.interface;
      return o;
    }
    if (s.type === "hosts") {
      delete o.server;
      delete o.server_port;
      delete o.domain_resolver;
      delete o.detour;
      delete o.inet4_range;
      delete o.inet6_range;
      delete o.interface;
      const mapped = parseHostsMap(s.predefined);
      if (mapped) o.predefined = mapped;
      else delete o.predefined;
      if (s.hostsPath) o.path = lines(s.hostsPath).length > 1 ? lines(s.hostsPath) : s.hostsPath.trim();
      else delete o.path;
      return o;
    }
    if (s.type === "dhcp") {
      delete o.server;
      delete o.server_port;
      delete o.path;
      delete o.inet4_range;
      delete o.inet6_range;
      delete o.predefined;
      if (s.interfaceName) o.interface = s.interfaceName;
      else delete o.interface;
      if (s.detour) o.detour = outboundRef(s.detour);
      else delete o.detour;
      if (s.resolver) o.domain_resolver = dnsRef(s.resolver);
      else delete o.domain_resolver;
      return o;
    }
    delete o.predefined;
    delete o.interface;
    o.server = s.server;
    if (s.port) o.server_port = +s.port;
    else delete o.server_port;
    if (["https", "h3"].includes(s.type)) o.path = s.path || "/dns-query";
    else delete o.path;
    if (s.detour) o.detour = outboundRef(s.detour);
    else delete o.detour;
    if (s.resolver) o.domain_resolver = dnsRef(s.resolver);
    else delete o.domain_resolver;
    return o;
  });
  const dnsRules = d.rules.flatMap((r) => {
    if (r.type === "custom") return customRules(r, "singbox");
    const o = structuredClone(r.nativeRule || {}),
      matchKeys = [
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
    if (r.type !== "native") {
      for (const key of matchKeys) delete o[key];
      const values = lines(r.values);
      o[r.type] = values.map((v) => (r.type === "port" ? +v : v));
    }
    delete o.strategy;
    o.action = r.action || o.action || "route";
    if (o.action === "route") o.server = dnsRef(r.server || o.server);
    else delete o.server;
    if (r.disableCache) o.disable_cache = true;
    else delete o.disable_cache;
    if (r.disableOptimisticCache) o.disable_optimistic_cache = true;
    else delete o.disable_optimistic_cache;
    if (optInt(r.rewriteTtl) !== undefined) o.rewrite_ttl = optInt(r.rewriteTtl);
    else delete o.rewrite_ttl;
    if (r.clientSubnet) o.client_subnet = r.clientSubnet;
    else delete o.client_subnet;
    return o;
  });
  const enabledRouteRules = c.rules.filter((r) => r.enabled);
  const nativeRouteAnchors = c.nativeRouteAnchors || [
    ...(c.nativeRoutePrefix || []).map((rule) => ({ after: 0, rule })),
    ...(c.nativeRouteSuffix || []).map((rule) => ({
      after: enabledRouteRules.length,
      rule,
    })),
  ];
  const anchorsByPosition = new Map();
  for (const anchor of nativeRouteAnchors) {
    const position = Math.min(
      Math.max(0, Number(anchor.after) || 0),
      enabledRouteRules.length,
    );
    const entries = anchorsByPosition.get(position) || [];
    entries.push(anchor.rule);
    anchorsByPosition.set(position, entries);
  }
  const routeRules = [];
  for (let index = 0; index <= enabledRouteRules.length; index++) {
    routeRules.push(
      ...(anchorsByPosition.get(index) || []).map((rule) =>
        structuredClone(rule),
      ),
    );
    if (index === enabledRouteRules.length) break;
    const r = enabledRouteRules[index];
    if (r.type === "custom") {
      routeRules.push(...customRules(r, "singbox"));
      continue;
    }
    const o = structuredClone(r.nativeRule || {}),
      keys = [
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
    if (r.type !== "native") {
      for (const key of keys) delete o[key];
      if (r.type === "ruleset") o.rule_set = r.sources.map(fileTag);
      else o[r.type] = lines(r.values).map((v) => (r.type === "port" ? +v : v));
    }
    if (r.policy === "REJECT") {
      delete o.outbound;
      o.action = "reject";
    } else {
      o.action = "route";
      o.outbound = outboundRef(r.policy);
    }
    routeRules.push(o);
  }
  const configuredSources = sources(c),
    sourceTags = new Set(configuredSources.map((f) => f.tag)),
    sets = [
      ...(base.route?.rule_set || []).filter((x) => !sourceTags.has(x.tag)),
      ...configuredSources.map((f) => {
        const old =
          (base.route?.rule_set || []).find((x) => x.tag === f.tag) || {};
        return {
          ...old,
          type: "remote",
          tag: f.tag,
          format: f.ext === "srs" ? "binary" : "source",
          url: f.url,
          http_client: {
            ...(old.http_client || {}),
            detour: outboundRef(
              old.http_client?.detour || c.ruleDownload || "PROXY",
            ),
          },
          update_interval: old.update_interval || "1d",
        };
      }),
    ];
  const out = base,
    gen = c.general || {},
    rt = c.route || {};
  out.log = {
    ...(base.log || {}),
    ...(gen.logDisabled ? { disabled: true } : {}),
    level: c.logLevel,
    ...(gen.logOutput ? { output: gen.logOutput } : {}),
    ...(gen.logTimestamp !== undefined ? { timestamp: Boolean(gen.logTimestamp) } : {}),
  };
  if (!gen.logDisabled) delete out.log.disabled;
  if (!gen.logOutput) delete out.log.output;
  out.dns = {
    ...(base.dns || {}),
    servers,
    rules: dnsRules,
    final: d.final,
    ...(d.strategy ? { strategy: d.strategy } : {}),
    ...(d.timeout ? { timeout: d.timeout } : {}),
    reverse_mapping: d.reverse,
    disable_cache: !d.cache,
    ...(d.disableExpire ? { disable_expire: true } : {}),
    ...(d.optimistic ? { optimistic: true } : {}),
    ...(optInt(d.cacheCapacity) !== undefined ? { cache_capacity: optInt(d.cacheCapacity) } : {}),
    ...(d.clientSubnet ? { client_subnet: d.clientSubnet } : {}),
  };
  if (!d.strategy) delete out.dns.strategy;
  if (!d.timeout) delete out.dns.timeout;
  if (!d.disableExpire) delete out.dns.disable_expire;
  if (!d.optimistic) delete out.dns.optimistic;
  if (!d.clientSubnet) delete out.dns.client_subnet;
  if (optInt(d.cacheCapacity) === undefined) delete out.dns.cache_capacity;
  if (gen.ntpEnabled) {
    out.ntp = {
      ...(base.ntp || {}),
      enabled: true,
      server: gen.ntpServer || "time.apple.com",
      server_port: optInt(gen.ntpPort) ?? 123,
      interval: gen.ntpInterval || "30m",
      ...(gen.ntpWriteToSystem ? { write_to_system: true } : {}),
      ...(gen.ntpDetour ? { detour: outboundRef(gen.ntpDetour) } : {}),
      ...(gen.ntpDomainResolver ? { domain_resolver: dnsRef(gen.ntpDomainResolver) } : {}),
    };
  } else delete out.ntp;
  if (gen.certStore) {
    out.certificate = { ...(base.certificate || {}), store: gen.certStore };
  } else delete out.certificate;
  const byNativeTag = new Map(c.groups.map((g) => [g.nativeTag || g.name, g]));
  const buildGroupObj = (g, baseObj = {}) => {
    const obj = {
      ...structuredClone(baseObj),
      type: g.type === "select" ? "selector" : "urltest",
      tag: g.name,
      outbounds: members(g, c).map(outboundRef),
      ...(g.type === "select"
        ? { ...(g.defaultMember ? { default: outboundRef(g.defaultMember) } : {}) }
        : {
            url: g.url,
            interval: String(g.interval || 300) + "s",
            ...(optInt(g.tolerance) !== undefined ? { tolerance: optInt(g.tolerance) } : {}),
            ...(g.idleTimeout ? { idle_timeout: g.idleTimeout } : {}),
          }),
      ...(g.interruptExistConnections ? { interrupt_exist_connections: true } : {}),
    };
    return obj;
  };
  const builtGroups = [];
  for (const original of nativeOutbounds) {
    if (groupTypes.has(original.type)) {
      const g = byNativeTag.get(original.tag);
      if (!g) continue;
      builtGroups.push(buildGroupObj(g, g.nativeObject || original));
      byNativeTag.delete(original.tag);
    } else builtGroups.push(original);
  }
  for (const g of c.groups)
    if (byNativeTag.has(g.nativeTag || g.name))
      builtGroups.push(buildGroupObj(g));
  const knownTags = new Set(builtGroups.map((o) => o.tag));
  for (const n of c.nodes) {
    const item = structuredClone(n);
    item.tag = item.tag || item.name;
    if (item.tag && !knownTags.has(item.tag)) {
      builtGroups.push(item);
      knownTags.add(item.tag);
    }
  }
  if (!builtGroups.some((o) => o.type === "direct"))
    builtGroups.unshift({ type: "direct", tag: "DIRECT" });
  out.outbounds = builtGroups;
  const sbInbounds = Array.isArray(c.inbounds)
    ? c.inbounds
    : migrateLegacySingboxInbounds(i);
  const nextInbounds = [];
  for (const item of sbInbounds) {
    if (item.type === "custom") {
      const parsed = JSON.parse(String(item.values || "").trim());
      nextInbounds.push(parsed);
      continue;
    }
    const baseInb = structuredClone(item.native || {});
    if (item.type === "tun") {
      const tun = {
        ...baseInb,
        type: "tun",
        tag: String(item.tag || "tun-in").trim(),
        ...(item.device ? { interface_name: item.device } : {}),
        address: lines(item.address),
        mtu: +item.mtu || 1500,
        auto_route: item.autoRoute !== false,
        strict_route: Boolean(item.strictRoute),
        dns_mode: item.dnsMode || "hijack",
      };
      delete tun.stack;
      if (!item.device) delete tun.interface_name;
      if (item.autoRedirect) tun.auto_redirect = true;
      else delete tun.auto_redirect;
      if (lines(item.dnsAddress).length)
        tun.dns_address =
          lines(item.dnsAddress).length === 1
            ? lines(item.dnsAddress)[0]
            : lines(item.dnsAddress);
      else delete tun.dns_address;
      if (item.udpTimeout) tun.udp_timeout = item.udpTimeout;
      else delete tun.udp_timeout;
      if (item.udpMapping) tun.udp_mapping = true;
      else delete tun.udp_mapping;
      if (lines(item.routeExclude).length)
        tun.route_exclude_address = lines(item.routeExclude);
      else delete tun.route_exclude_address;
      if (lines(item.routeAddress).length)
        tun.route_address = lines(item.routeAddress);
      else delete tun.route_address;
      nextInbounds.push(tun);
      continue;
    }
    const obj = {
      ...baseInb,
      type: item.type,
      tag: String(item.tag || item.type + "-in").trim(),
      listen: item.listen || "127.0.0.1",
      listen_port: +item.port,
    };
    if (["mixed", "socks", "http"].includes(item.type)) {
      if (item.username && item.password)
        obj.users = [{ username: item.username, password: item.password }];
      else delete obj.users;
    }
    if (["mixed", "http"].includes(item.type)) {
      if (item.setSystemProxy) obj.set_system_proxy = true;
      else delete obj.set_system_proxy;
    }
    if (["mixed", "socks", "http"].includes(item.type)) {
      if (item.tcpFastOpen) obj.tcp_fast_open = true;
      else delete obj.tcp_fast_open;
    }
    if (item.type === "mixed") {
      if (item.tcpMultiPath) obj.tcp_multi_path = true;
      else delete obj.tcp_multi_path;
    }
    if (["mixed", "socks"].includes(item.type)) {
      if (item.udpFragment) obj.udp_fragment = true;
      else delete obj.udp_fragment;
    }
    if (item.type === "direct") {
      if (item.network) obj.network = item.network;
      else delete obj.network;
      if (item.overrideAddress) obj.override_address = item.overrideAddress;
      else delete obj.override_address;
      if (optInt(item.overridePort) !== undefined)
        obj.override_port = optInt(item.overridePort);
      else delete obj.override_port;
    }
    if (item.type === "tproxy") {
      if (item.network) obj.network = item.network;
      else delete obj.network;
      if (item.udpMapping) obj.udp_mapping = true;
      else delete obj.udp_mapping;
    }
    nextInbounds.push(obj);
  }
  out.inbounds = nextInbounds;
  out.route = {
    ...(base.route || {}),
    rules: routeRules,
    rule_set: sets,
    final: outboundRef(c.final),
    auto_detect_interface:
      rt.autoDetectInterface ?? base.route?.auto_detect_interface ?? true,
    default_domain_resolver:
      (rt.defaultDomainResolver ? dnsRef(rt.defaultDomainResolver) : null) ||
      d.servers.find((s) => s.type !== "fakeip")?.tag ||
      base.route?.default_domain_resolver,
  };
  if (rt.findProcess) out.route.find_process = true;
  else delete out.route.find_process;
  if (rt.overrideAndroidVpn) out.route.override_android_vpn = true;
  else delete out.route.override_android_vpn;
  if (rt.defaultInterface) out.route.default_interface = rt.defaultInterface;
  else delete out.route.default_interface;
  if (rt.defaultNetworkStrategy)
    out.route.default_network_strategy = rt.defaultNetworkStrategy;
  else delete out.route.default_network_strategy;

  const cacheEnabled = gen.cacheEnabled !== false;
  const cacheFile = {
    ...(base.experimental?.cache_file || {}),
    enabled: cacheEnabled,
  };
  if (cacheEnabled) {
    if (gen.cachePath) cacheFile.path = gen.cachePath;
    else delete cacheFile.path;
    if (gen.cacheId) cacheFile.cache_id = gen.cacheId;
    else delete cacheFile.cache_id;
    cacheFile.store_fakeip = Boolean(gen.storeFakeIp);
    cacheFile.store_dns = Boolean(gen.storeDns);
    if (gen.cacheBufferSize !== "" && gen.cacheBufferSize !== undefined) {
      const num = optInt(gen.cacheBufferSize);
      cacheFile.buffer_size = num !== undefined ? num : String(gen.cacheBufferSize).trim();
    } else delete cacheFile.buffer_size;
    if (gen.cacheFlushInterval) cacheFile.flush_interval = gen.cacheFlushInterval;
    else delete cacheFile.flush_interval;
  } else {
    delete cacheFile.path;
    delete cacheFile.cache_id;
    delete cacheFile.store_fakeip;
    delete cacheFile.store_dns;
    delete cacheFile.buffer_size;
    delete cacheFile.flush_interval;
  }
  out.experimental = {
    ...(base.experimental || {}),
    cache_file: cacheFile,
  };
  if (p.enabled)
    out.experimental.clash_api = {
      ...(out.experimental.clash_api || {}),
      external_controller: p.listen,
      secret: p.secret,
      ...(p.ui ? { external_ui: p.ui } : {}),
      ...(p.url ? { external_ui_download_url: p.url } : {}),
      ...(p.downloadDetour
        ? { external_ui_download_detour: outboundRef(p.downloadDetour) }
        : {}),
      ...(p.defaultMode ? { default_mode: p.defaultMode } : {}),
      ...(lines(p.corsOrigins).length
        ? { access_control_allow_origin: lines(p.corsOrigins) }
        : {}),
      ...(p.corsPrivateNetwork
        ? { access_control_allow_private_network: true }
        : {}),
    };
  else delete out.experimental.clash_api;
  if (p.v2rayApiEnabled)
    out.experimental.v2ray_api = {
      listen: p.v2rayListen || "127.0.0.1:10085",
      stats: { enabled: p.v2rayStatsEnabled !== false },
    };
  else delete out.experimental.v2ray_api;
  return out;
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
export function mergeIni(base, extra) {
  const sections = parseIni(base);
  for (const [k, values] of Object.entries(validateConf(extra))) {
    sections[k] ??= [];
    for (const s of values) {
      const m = s.match(/^([\w.-]+)\s*=/);
      const index = m
        ? sections[k].findIndex(
            (v) => v.match(/^([^=]+?)\s*=/)?.[1].trim() === m[1].trim(),
          )
        : -1;
      if (index >= 0) sections[k][index] = s;
      else sections[k].push(s);
    }
  }
  return (
    Object.entries(sections)
      .map(([k, v]) => (k ? "[" + k + "]\n" : "") + v.join("\n"))
      .join("\n\n") + "\n"
  );
}
export function overlayIni(
  base,
  generated,
  replaceSections = [
    "filter_local",
    "filter_remote",
    "policy",
    "server_local",
    "rewrite_local",
    "mitm",
  ],
) {
  const baseSections = parseIni(base),
    generatedSections = parseIni(generated),
    entries = new Map();
  for (const [name, values] of Object.entries(baseSections))
    entries.set(name.toLowerCase(), { name, values });
  for (const [name, values] of Object.entries(generatedSections)) {
    const key = name.toLowerCase(),
      old = entries.get(key);
    if (old && !replaceSections.includes(key)) {
      const merged = [...old.values];
      for (const value of values) {
        const m = value.match(/^([^=]+?)\s*=/),
          index = m
            ? merged.findIndex(
                (x) => x.match(/^([^=]+?)\s*=/)?.[1].trim() === m[1].trim(),
              )
            : -1;
        if (index >= 0) merged[index] = value;
        else merged.push(value);
      }
      entries.set(key, { name: old.name, values: merged });
    } else entries.set(key, { name: old?.name || name, values });
  }
  return (
    [...entries.values()]
      .map(({ name, values }) => "[" + name + "]\n" + values.join("\n"))
      .join("\n\n") + "\n"
  );
}
function iniConfig(c, client, resolved) {
  const q = client === "quantumultx",
    s = {},
    d = c.dns,
    m = c.mitm,
    gen = c.general || {},
    put = (k, v) =>
      (s[k] = v.filter((x) => x !== null && x !== undefined && x !== "")),
    policy = (x) =>
      q ? (x === "DIRECT" ? "direct" : x === "REJECT" ? "reject" : x) : x;
  const native = c.nodes.map((n) => n._native || "").filter(Boolean);
  if (native.length !== c.nodes.length)
    throw Error("节点格式不匹配，请为当前客户端重新获取");
  const groups = c.groups.map((g) => {
    const mem = members(g, c).map(policy),
      hasRegex = (g.sourceMeta || []).some((x) =>
        /^(resource|server)-tag-regex=/i.test(x),
      );
    if (!mem.length && g.includeNodes && !hasRegex)
      mem.push(q ? "proxy" : "PROXY");
    if (!mem.length && !hasRegex) throw Error("策略组 " + g.name + " 没有成员");
    if (q) {
      const metaList = [...(g.sourceMeta || [])];
      const setMeta = (key, val) => {
        const idx = metaList.findIndex((item) =>
          new RegExp("^" + key + "\\s*=", "i").test(item),
        );
        if (val === undefined || val === null || val === "") {
          if (idx >= 0) metaList.splice(idx, 1);
          return;
        }
        const entry = key + "=" + val;
        if (idx >= 0) metaList[idx] = entry;
        else metaList.push(entry);
      };
      if (g.type !== "select") {
        if (optInt(g.interval) !== undefined)
          setMeta("check-interval", optInt(g.interval));
        if (g.type === "url-test" && optInt(g.tolerance) !== undefined)
          setMeta("tolerance", optInt(g.tolerance));
      }
      const meta = metaList.join(", ");
      return (
        (g.type === "select"
          ? "static"
          : g.type === "fallback"
            ? "available"
            : g.type === "load-balance"
              ? "round-robin"
              : "url-latency-benchmark") +
        "=" +
        atom(g.name, "组名") +
        (mem.length ? ", " + mem.join(", ") : "") +
        (meta ? ", " + meta : "")
      );
    }
    return (
      atom(g.name, "组名") +
      " = " +
      g.type +
      ", " +
      mem.join(", ") +
      (g.type === "select"
        ? ""
        : ", url=" +
          line(g.url) +
          ", interval=" +
          g.interval +
          (g.type === "url-test" && optInt(g.tolerance) !== undefined
            ? ", tolerance=" + optInt(g.tolerance)
            : ""))
    );
  });
  const inline = [],
    remote = [];
  for (const r of c.rules.filter((r) => r.enabled)) {
    if (r.type === "custom") {
      inline.push(...customRules(r, client));
      continue;
    }
    const target = policy(r.policy);
    if (r.type === "ruleset")
      for (const f of r.sources) {
        if (q && f.iosNative) {
          const raw = String(f.raw || f.url),
            tag = f.tag || r.name,
            value = /force-policy\s*=/i.test(raw)
              ? raw.replace(
                  /((?:^|,)\s*force-policy\s*=\s*)[^,]+/i,
                  "$1" + target,
                )
              : raw + ", force-policy=" + target;
          remote.push(tag ? (/(?:^|,)\s*tag\s*=/i.test(value)
            ? value.replace(/((?:^|,)\s*tag\s*=\s*)[^,]+/i, (_, prefix) => prefix + tag)
            : value + ", tag=" + tag) : value);
          continue;
        }
        if (resolved[f.url] === undefined) {
          throw Error("输出前需要加载规则集内容");
        }
        const normalized = normalizeList(resolved[f.url]);
        const entries = q
          ? convertListToQX(normalized, target)
          : inlineList(normalized, target);
        for (const entry of entries) inline.push(entry);
      }
    else if (q && r.type === "native" && r.nativeRule?.raw) {
      const parts = r.nativeRule.raw.split(",");
      parts[parts.length - 1] = target;
      inline.push(parts.join(","));
    } else if (r.type === "native")
      throw Error(
        "「" +
          r.name +
          "」是 Quantumult X 原生规则，无法无损转换为 " +
          CLIENTS[client].name +
          "。",
      );
    else
      for (const value of lines(r.values)) {
        const types = q
            ? {
                domain: "host",
                domain_suffix: "host-suffix",
                domain_keyword: "host-keyword",
                ip_cidr: value.includes(":") ? "ip6-cidr" : "ip-cidr",
                port: "dest-port",
                geoip: "geoip",
                user_agent: "user-agent",
              }
            : ruleMap,
          kind =
            r.type === "ip_cidr" && !q && value.includes(":")
              ? "IP-CIDR6"
              : types[r.type];
        if (!kind) throw Error("当前客户端不支持规则类型：" + r.type);
        inline.push(
          kind +
            "," +
            atom(value, "规则值") +
            "," +
            atom(target, "策略") +
            (!q && r.type === "ip_cidr" ? ",no-resolve" : ""),
        );
      }
  }
  inline.push((q ? "final," : "FINAL,") + policy(c.final));
  const csv = (v) => lines(v).join(", ");
  if (q) {
    put("general", [
      "server_check_url = " + line(gen.serverCheckUrl || "https://www.gstatic.com/generate_204"),
      optInt(gen.serverCheckTimeout) !== undefined
        ? "server_check_timeout = " + optInt(gen.serverCheckTimeout)
        : null,
      gen.networkCheckUrl ? "network_check_url = " + line(gen.networkCheckUrl) : null,
      gen.serverCheckUserAgent
        ? "server_check_user_agent = " + line(gen.serverCheckUserAgent)
        : null,
      gen.dohUserAgent ? "doh_user_agent = " + line(gen.dohUserAgent) : null,
      gen.geoLocationChecker
        ? "geo_location_checker = " + line(gen.geoLocationChecker)
        : null,
      gen.resourceParserUrl
        ? "resource_parser_url = " + line(gen.resourceParserUrl)
        : null,
      gen.profileImgUrl ? "profile_img_url = " + line(gen.profileImgUrl) : null,
      gen.runningModeTrigger
        ? "running_mode_trigger = " + line(gen.runningModeTrigger)
        : null,
      gen.dnsRejectDomainBehavior && gen.dnsRejectDomainBehavior !== "loopback"
        ? "dns_reject_domain_behavior = " + line(gen.dnsRejectDomainBehavior)
        : null,
      gen.udpPolicyNotSupportedBehavior
        ? "udp_policy_not_supported_behavior = " + line(gen.udpPolicyNotSupportedBehavior)
        : null,
      gen.fallbackUdpPolicy
        ? "fallback_udp_policy = " + line(gen.fallbackUdpPolicy)
        : null,
      gen.icmpAutoReply ? "icmp_auto_reply = true" : null,
      csv(gen.dnsExclusionList) ? "dns_exclusion_list = " + csv(gen.dnsExclusionList) : null,
      csv(gen.excludedRoutes) ? "excluded_routes = " + csv(gen.excludedRoutes) : null,
      gen.udpWhitelist ? "udp_whitelist = " + line(gen.udpWhitelist) : null,
      gen.udpDropList ? "udp_drop_list = " + line(gen.udpDropList) : null,
      gen.ssidSuspendedList ? "ssid_suspended_list = " + line(gen.ssidSuspendedList) : null,
      gen.enhancedCompatibilitySsidList
        ? "enhanced_compatibility_ssid_list = " + line(gen.enhancedCompatibilitySsidList)
        : null,
    ]);
    put("dns", [
      d.noSystem ? "no-system" : null,
      d.noIpv6 ? "no-ipv6" : null,
      d.preferDoh3 ? "prefer-doh3" : null,
      ...lines(d.servers).map((x) => "server = " + line(x)),
      d.doh ? "doh-server = " + line(d.doh) : null,
      d.doq ? "doq-server = " + line(d.doq) : null,
      csv(d.circumventIpv4) ? "circumvent-ipv4-answer = " + csv(d.circumventIpv4) : null,
      csv(d.circumventIpv6) ? "circumvent-ipv6-answer = " + csv(d.circumventIpv6) : null,
      ...String(d.policies || "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
    ]);
    put("policy", groups);
    put("server_local", native);
    put("filter_local", inline);
    put("filter_remote", remote);
    put("rewrite_local", m.rewrite.split("\n"));
    if (m.enabled)
      put("mitm", [
        "hostname = " + (lines(m.hostname).join(", ") || "*.example.com"),
        m.skipCertVerify ? "skip-server-cert-verify = true" : null,
        m.passphrase ? "passphrase = " + line(m.passphrase) : null,
        m.p12 ? "p12 = " + line(m.p12) : null,
      ]);
  } else {
    const general =
      client === "loon"
        ? [
            "dns-server = " + line(d.servers),
            "ip-mode = " + (d.ipMode || "v4-only"),
          ]
        : ["dns-server = " + line(d.servers), "ipv6 = " + c.ipv6];
    if (client === "loon") {
      if (d.doh) general.push("doh-server = " + line(d.doh));
      if (d.doq) general.push("doq-server = " + line(d.doq));
      if (gen.allowUdpProxy === false) general.push("allow-udp-proxy = false");
      if (gen.allowWifiAccess) {
        general.push("allow-wifi-access = true");
        if (optInt(gen.wifiHttpPort) !== undefined)
          general.push("wifi-access-http-port = " + optInt(gen.wifiHttpPort));
        if (optInt(gen.wifiSocksPort) !== undefined)
          general.push("wifi-access-socket5-port = " + optInt(gen.wifiSocksPort));
      }
      if (gen.disableStun) general.push("disable-stun = true");
      if (gen.enableDnsHijack) general.push("enable-dns-hijack = true");
      if (gen.proxyTestUrl) general.push("proxy-test-url = " + line(gen.proxyTestUrl));
      if (gen.internetTestUrl) general.push("internet-test-url = " + line(gen.internetTestUrl));
      if (optInt(gen.testTimeout) !== undefined)
        general.push("test-timeout = " + optInt(gen.testTimeout));
      if (gen.resourceParser) general.push("resource-parser = " + line(gen.resourceParser));
      if (gen.ssidTrigger) general.push("ssid-trigger = " + line(gen.ssidTrigger));
      if (csv(gen.skipProxy)) general.push("skip-proxy = " + csv(gen.skipProxy));
      if (csv(gen.bypassTun)) general.push("bypass-tun = " + csv(gen.bypassTun));
      if (csv(gen.realIp)) general.push("real-ip = " + csv(gen.realIp));
    }
    if (client === "shadowrocket") {
      if (d.fallback) general.push("fallback-dns-server = " + line(d.fallback));
      if (d.dnsFallbackSystem) general.push("dns-fallback-system = true");
      if (d.dnsDirectSystem) general.push("dns-direct-system = true");
      if (d.dnsDirectFallbackProxy) general.push("dns-direct-fallback-proxy = true");
      if (gen.preferIpv6) general.push("prefer-ipv6 = true");
      if (gen.bypassSystem === false) general.push("bypass-system = false");
      if (gen.icmpAutoReply === false) general.push("icmp-auto-reply = false");
      if (gen.alwaysRejectUrlRewrite) general.push("always-reject-url-rewrite = true");
      if (gen.useLocalHostItemForProxy)
        general.push("use-local-host-item-for-proxy = true");
      if (gen.proxyTestUrl) general.push("proxy-test-url = " + line(gen.proxyTestUrl));
      if (gen.internetTestUrl) general.push("internet-test-url = " + line(gen.internetTestUrl));
      if (optInt(gen.testTimeout) !== undefined)
        general.push("test-timeout = " + optInt(gen.testTimeout));
      if (optInt(gen.resourceTimeout) !== undefined)
        general.push("resource-timeout = " + optInt(gen.resourceTimeout));
      if (gen.autoUpdate) general.push("auto-update = true");
      if (gen.updateUrl) general.push("update-url = " + line(gen.updateUrl));
      if (csv(gen.skipProxy)) general.push("skip-proxy = " + csv(gen.skipProxy));
      if (csv(gen.bypassTun)) general.push("bypass-tun = " + csv(gen.bypassTun));
      if (csv(gen.tunExcludedRoutes))
        general.push("tun-excluded-routes = " + csv(gen.tunExcludedRoutes));
      if (csv(gen.tunIncludedRoutes))
        general.push("tun-included-routes = " + csv(gen.tunIncludedRoutes));
      if (csv(gen.alwaysRealIp)) general.push("always-real-ip = " + csv(gen.alwaysRealIp));
      if (csv(gen.dnsHijack)) general.push("dns-hijack = " + csv(gen.dnsHijack));
      if (csv(gen.privateIpAnswer))
        general.push("private-ip-answer = " + csv(gen.privateIpAnswer));
    }
    put("General", general);
    put("Proxy", native);
    put("Proxy Group", groups);
    put("Rule", inline);
    if (remote.length) put("Remote Rule", remote);
    if (d.hosts) put("Host", d.hosts.split("\n"));
    if (m.rewrite)
      put(client === "loon" ? "Rewrite" : "URL Rewrite", m.rewrite.split("\n"));
    if (m.script) put("Script", m.script.split("\n"));
    if (m.enabled)
      put(client === "loon" ? "MitM" : "MITM", [
        "enable = true",
        m.h2 ? "h2 = true" : null,
        m.skipCertVerify ? "skip-server-cert-verify = true" : null,
        m.p12 ? "ca-p12 = " + line(m.p12) : null,
        m.passphrase ? "ca-passphrase = " + line(m.passphrase) : null,
        "hostname = " + lines(m.hostname).join(", "),
      ]);
  }
  return (
    Object.entries(s)
      .map(([k, v]) => "[" + k + "]\n" + v.join("\n"))
      .join("\n\n") + "\n"
  );
}
export function convertListToQX(text, policy) {
  const map = {
    DOMAIN: "host",
    "DOMAIN-SUFFIX": "host-suffix",
    "DOMAIN-KEYWORD": "host-keyword",
    "IP-CIDR": "ip-cidr",
    "IP-CIDR6": "ip6-cidr",
    "DST-PORT": "dest-port",
    GEOIP: "geoip",
    "USER-AGENT": "user-agent",
    HOST: "host",
    "HOST-SUFFIX": "host-suffix",
    "HOST-KEYWORD": "host-keyword",
    "IP6-CIDR": "ip6-cidr",
  };
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !/^(#|;|\/\/)/.test(s))
    .map((s) => {
      const [t, v] = s.split(",").map((x) => x.trim());
      if (!map[t?.toUpperCase()] || !v)
        throw Error("暂不支持的 Quantumult X 规则：" + t);
      return map[t.toUpperCase()] + "," + v + "," + policy;
    });
}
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
      (n) =>
        !["direct", "block", "dns", "selector", "urltest"].includes(n.type),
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
