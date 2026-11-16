import { normalizeList, inlineList } from "./rule-adapter.mjs";
import YAML from "yaml";
import {
  CLIENTS,
  lines,
  fileTag,
  compatible,
  inferBehavior,
  activeClientConfig,
} from "./public/model.js";
const ruleMap = {
  domain: "DOMAIN",
  domain_suffix: "DOMAIN-SUFFIX",
  domain_keyword: "DOMAIN-KEYWORD",
  ip_cidr: "IP-CIDR",
  port: "DST-PORT",
  process_name: "PROCESS-NAME",
  network: "NETWORK",
  protocol: "PROTOCOL",
  clash_mode: "MODE",
  geoip: "GEOIP",
  user_agent: "USER-AGENT",
};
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
    if (["mihomo", "singbox"].includes(client)) {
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
const objectSectionKeys = {
    mihomo: {
      dns: ["dns"],
      rules: ["rule-providers", "rules"],
      groups: ["proxies", "proxy-groups"],
      inbounds: ["mixed-port", "port", "socks-port", "redir-port", "tproxy-port", "allow-lan", "bind-address", "authentication", "tun", "listeners"],
      panel: ["external-controller", "secret", "external-ui", "external-ui-url"],
      mitm: [],
    },
    singbox: {
      dns: ["dns"],
      rules: ["route"],
      groups: ["outbounds"],
      inbounds: ["inbounds"],
      panel: ["experimental"],
      mitm: [],
    },
  };
const iniSectionNames = {
    dns: ["dns", "general", "host"],
    rules: ["rule", "remote rule", "filter_local", "filter_remote"],
    groups: ["proxy", "proxy group", "policy", "server_local", "server_remote"],
    mitm: ["rewrite", "url rewrite", "script", "mitm", "rewrite_local", "rewrite_remote"],
    panel: [],
  };
function parseConfigSection(client, section, text) {
  const errors = validateConfigText(client, text).errors;
  if (errors.length) throw Error(errors[0]);
  const parsed = client === "mihomo" ? YAML.parse(text) : client === "singbox" ? JSON.parse(text) : parseIni(text);
  if (!fullConfigSections.has(section)) {
    const allowed = objectSectionKeys[client]?.[section] || iniSectionNames[section] || [];
    for (const key of Object.keys(parsed))
      if (!allowed.includes(client === "mihomo" || client === "singbox" ? key : key.toLowerCase()))
        throw Error("此部分不包含配置字段：" + key);
  }
  return ["mihomo", "singbox"].includes(client) ? deepMerge({}, parsed) : parsed;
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
    const keys = objectSectionKeys[client]?.[section];
    if (!keys) return result;
    if (!keys.length) return { ...result, config: {}, text: "" };
    const config = Object.fromEntries(keys.filter(key => key in result.config).map(key => [key, result.config[key]]));
    if (!Object.keys(config).length) return { ...result, config, text: "" };
    const text = client === "mihomo" ? YAML.stringify(config) : JSON.stringify(config, null, 2);
    return { ...result, config, text };
  }
  const selected = new Set(iniSectionNames[section] || []);
  if (!selected.size) return { ...result, text: "" };
  const sections = parseIni(result.text);
  const text = Object.entries(sections)
    .filter(([name]) => selected.has(name.toLowerCase()))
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
    if (client === "singbox") {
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
  if (mode === "full" && !c.nodes?.length)
    errors.push("完整配置需要先获取或导入节点。");
  const groups = c.groups.map((g) => g.name),
    names = [...groups, "DIRECT", "REJECT"],
    nodeNames = c.nodes.map((n) => n.name || n.tag);
  if (groups.some((x) => !x.trim()) || new Set(groups).size !== groups.length)
    errors.push("策略组名称不能为空或重复");
  if (groups.some((x) => ["DIRECT", "REJECT"].includes(x)))
    errors.push("DIRECT / REJECT 是保留策略");
  if (
    new Set(nodeNames).size !== nodeNames.length ||
    nodeNames.some((n) => names.includes(n))
  )
    errors.push("节点名称重复或与策略组冲突");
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
      lines(r.values).some((x) => !/^\d+$/.test(x) || +x < 1 || +x > 65535)
    )
      errors.push("端口规则每行填写一个 1–65535 的整数");
    if (r.type === "process_name" && !["mihomo", "singbox"].includes(client))
      errors.push("当前客户端不支持可视化进程规则");
  }
  if (
    c.inbound?.mixed &&
    (!Number.isInteger(+c.inbound.port) ||
      +c.inbound.port < 1 ||
      +c.inbound.port > 65535)
  )
    errors.push("Mixed 端口必须是 1–65535");
  if (c.panel?.enabled && !c.panel.secret)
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
      if (!["fakeip", "local"].includes(s.type) && !s.server)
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
  if (!["mihomo", "singbox"].includes(client) && sources(c).length)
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
          for (const key of objectSectionKeys[client]?.[section] || []) delete config[key];
          Object.assign(config, extra);
        }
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
        const selected = new Set(iniSectionNames[section] || []);
        const sections = fullConfigSections.has(section) ? {} : Object.fromEntries(Object.entries(parseIni(text)).filter(([name]) => !selected.has(name.toLowerCase())));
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
    p = c.panel;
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
  const out = {
    "allow-lan": i.allowLan,
    "bind-address": i.listen,
    mode: "rule",
    "log-level": c.logLevel,
    ipv6: c.ipv6,
    dns: {
      enable: d.enabled,
      listen: d.listen,
      ipv6: c.ipv6,
      "enhanced-mode": d.mode,
      "default-nameserver": lines(d.defaultNameservers),
      nameserver: lines(d.nameservers),
      "proxy-server-nameserver": lines(d.proxyNameservers),
      "respect-rules": d.respectRules,
    },
    proxies: c.nodes.map(({ _native, ...n }) => n),
    "proxy-groups": c.groups.map((g) => ({
      name: g.name,
      type: g.type,
      proxies: members(g, c),
      ...(g.type !== "select" ? { url: g.url, interval: +g.interval } : {}),
    })),
    "rule-providers": providers,
    rules,
  };
  if (i.mixed) out["mixed-port"] = +i.port;
  if (i.username && i.password)
    out.authentication = [i.username + ":" + i.password];
  if (d.mode === "fake-ip") {
    out.dns["fake-ip-range"] = d.fakeip;
    if (d.fakeip6) out.dns["fake-ip-range6"] = d.fakeip6;
    out.dns["fake-ip-filter"] = lines(d.fakeFilter);
  }
  if (lines(d.fallback).length) out.dns.fallback = lines(d.fallback);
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
      "auto-route": i.autoRoute,
      "strict-route": i.strictRoute,
      "auto-detect-interface": true,
      "dns-hijack": ["any:53"],
    };
  if (p.enabled) {
    out["external-controller"] = p.listen;
    out.secret = p.secret;
    if (p.ui) out["external-ui"] = p.ui;
    if (p.url) out["external-ui-url"] = p.url;
  }
  return out;
}
function singbox(c) {
  const d = c.dns,
    i = c.inbound,
    p = c.panel;
  const servers = d.servers.map((s) => {
    if (s.type === "fakeip")
      return {
        type: "fakeip",
        tag: s.tag,
        ...(s.inet4 ? { inet4_range: s.inet4 } : {}),
        ...(s.inet6 ? { inet6_range: s.inet6 } : {}),
      };
    if (s.type === "local") return { type: "local", tag: s.tag };
    return {
      type: s.type,
      tag: s.tag,
      server: s.server,
      ...(s.port ? { server_port: +s.port } : {}),
      ...(["https", "h3"].includes(s.type)
        ? { path: s.path || "/dns-query" }
        : {}),
      ...(s.detour ? { detour: s.detour } : {}),
      ...(s.resolver ? { domain_resolver: s.resolver } : {}),
    };
  });
  const rules = [
    { action: "sniff" },
    { protocol: "dns", action: "hijack-dns" },
  ];
  for (const r of c.rules.filter((x) => x.enabled)) {
    const match =
      r.type === "ruleset"
        ? { rule_set: r.sources.map(fileTag) }
        : {
            [r.type]: lines(r.values).map((v) => (r.type === "port" ? +v : v)),
          };
    rules.push({
      ...match,
      ...(r.policy === "REJECT"
        ? { action: "reject" }
        : { action: "route", outbound: r.policy }),
    });
  }
  if (c.groups.some((g) => g.members.includes("REJECT")))
    throw Error("sing-box 请在路由中使用 reject 动作，不可作为出站组成员");
  if (c.groups.some((g) => g.type === "fallback"))
    throw Error("sing-box 请使用 select 或 url-test");
  if (c.final === "REJECT") throw Error("sing-box 兜底请选择有效出站");
  const out = {
    log: { level: c.logLevel },
    dns: {
      servers,
      rules: d.rules.map((r) => ({
        [r.type]: lines(r.values),
        action: r.action,
        ...(r.action === "route" ? { server: r.server } : {}),
      })),
      final: d.final,
      strategy: d.strategy,
      reverse_mapping: d.reverse,
      disable_cache: !d.cache,
    },
    inbounds: [],
    outbounds: [
      { type: "direct", tag: "DIRECT" },
      ...c.nodes.map(({ name, _native, ...n }) => ({
        ...n,
        tag: n.tag || name,
      })),
      ...c.groups.map((g) => ({
        type: g.type === "select" ? "selector" : "urltest",
        tag: g.name,
        outbounds: members(g, c),
        ...(g.type !== "select"
          ? { url: g.url, interval: g.interval + "s" }
          : {}),
      })),
    ],
    route: {
      rules,
      rule_set: sources(c).map((f) => ({
        type: "remote",
        tag: f.tag,
        format: f.ext === "srs" ? "binary" : "source",
        url: f.url,
        http_client: { detour: c.ruleDownload || "PROXY" },
        update_interval: "1d",
      })),
      final: c.final,
      auto_detect_interface: true,
      default_domain_resolver: d.servers.find((s) => s.type !== "fakeip")?.tag,
    },
    experimental: {
      cache_file: {
        enabled: d.cache,
        store_fakeip: d.servers.some((s) => s.type === "fakeip"),
      },
    },
  };
  if (i.mixed)
    out.inbounds.push({
      type: "mixed",
      tag: "mixed-in",
      listen: i.listen,
      listen_port: +i.port,
      ...(i.username && i.password
        ? { users: [{ username: i.username, password: i.password }] }
        : {}),
    });
  if (i.tun)
    out.inbounds.push({
      type: "tun",
      tag: "tun-in",
      ...(i.device ? { interface_name: i.device } : {}),
      address: lines(i.address),
      mtu: +i.mtu,
      auto_route: i.autoRoute,
      strict_route: i.strictRoute,
      dns_mode: i.dnsMode,
    });
  if (p.enabled)
    out.experimental.clash_api = {
      external_controller: p.listen,
      secret: p.secret,
      ...(p.ui ? { external_ui: p.ui } : {}),
      ...(p.url ? { external_ui_download_url: p.url } : {}),
    };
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
      return o;
    }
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
    o.action = r.action || o.action || "route";
    if (o.action === "route") o.server = dnsRef(r.server || o.server);
    else delete o.server;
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
  const out = base;
  out.log = { ...(base.log || {}), level: c.logLevel };
  out.dns = {
    ...(base.dns || {}),
    servers,
    rules: dnsRules,
    final: d.final,
    strategy: d.strategy,
    reverse_mapping: d.reverse,
    disable_cache: !d.cache,
  };
  const byNativeTag = new Map(c.groups.map((g) => [g.nativeTag || g.name, g]));
  const builtGroups = [];
  for (const original of nativeOutbounds) {
    if (groupTypes.has(original.type)) {
      const g = byNativeTag.get(original.tag);
      if (!g) continue;
      builtGroups.push({
        ...structuredClone(g.nativeObject || original),
        type: g.type === "select" ? "selector" : "urltest",
        tag: g.name,
        outbounds: members(g, c).map(outboundRef),
        ...(g.type === "select"
          ? {}
          : { url: g.url, interval: String(g.interval || 300) + "s" }),
      });
      byNativeTag.delete(original.tag);
    } else builtGroups.push(original);
  }
  for (const g of c.groups)
    if (byNativeTag.has(g.nativeTag || g.name))
      builtGroups.push({
        type: g.type === "select" ? "selector" : "urltest",
        tag: g.name,
        outbounds: members(g, c).map(outboundRef),
        ...(g.type === "select"
          ? {}
          : { url: g.url, interval: String(g.interval || 300) + "s" }),
      });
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
  const oldInbounds = base.inbounds || [],
    nextInbounds = [];
  for (const original of oldInbounds) {
    if (["mixed", "tun"].includes(original.type)) continue;
    nextInbounds.push(original);
  }
  const oldMixed = oldInbounds.find((x) => x.type === "mixed"),
    oldTun = oldInbounds.find((x) => x.type === "tun");
  if (i.mixed)
    nextInbounds.push({
      ...structuredClone(oldMixed || {}),
      type: "mixed",
      tag: oldMixed?.tag || "mixed-in",
      listen: i.listen,
      listen_port: +i.port,
      ...(i.username && i.password
        ? { users: [{ username: i.username, password: i.password }] }
        : { users: [] }),
    });
  if (i.tun) {
    const tun = {
      ...structuredClone(oldTun || {}),
      type: "tun",
      tag: oldTun?.tag || "tun-in",
      ...(i.device ? { interface_name: i.device } : {}),
      address: lines(i.address),
      mtu: +i.mtu,
      auto_route: i.autoRoute,
      strict_route: i.strictRoute,
      dns_mode: i.dnsMode,
    };
    delete tun.stack;
    if (i.routeExclude) tun.route_exclude_address = lines(i.routeExclude);
    nextInbounds.push(tun);
  }
  out.inbounds = nextInbounds;
  out.route = {
    ...(base.route || {}),
    rules: routeRules,
    rule_set: sets,
    final: outboundRef(c.final),
    auto_detect_interface: base.route?.auto_detect_interface ?? true,
    default_domain_resolver:
      d.servers.find((s) => s.type !== "fakeip")?.tag ||
      base.route?.default_domain_resolver,
  };
  out.experimental = {
    ...(base.experimental || {}),
    cache_file: {
      ...(base.experimental?.cache_file || {}),
      enabled: d.cache,
      store_fakeip: d.servers.some((s) => s.type === "fakeip"),
    },
  };
  if (p.enabled)
    out.experimental.clash_api = {
      ...(out.experimental.clash_api || {}),
      external_controller: p.listen,
      secret: p.secret,
      ...(p.ui ? { external_ui: p.ui } : {}),
      ...(p.url ? { external_ui_download_url: p.url } : {}),
    };
  else delete out.experimental.clash_api;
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
      const meta = (g.sourceMeta || []).join(", ");
      return (
        (g.type === "select"
          ? "static"
          : g.type === "fallback"
            ? "available"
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
        : ", url=" + line(g.url) + ", interval=" + g.interval)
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
        if (resolved[f.url] === undefined)
          throw Error("输出前需要加载规则集内容");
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
  if (q) {
    put("general", ["server_check_url = https://www.gstatic.com/generate_204"]);
    put("dns", [
      d.noSystem ? "no-system" : null,
      d.noIpv6 ? "no-ipv6" : null,
      ...lines(d.servers).map((x) => "server = " + line(x)),
      d.doh ? "doh-server = " + line(d.doh) : null,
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
    put("mitm", [
      m.enabled || lines(m.hostname).length
        ? "hostname = " + (lines(m.hostname).join(", ") || "*.example.com")
        : null,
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
    }
    if (client === "shadowrocket" && d.fallback)
      general.push("fallback-dns-server = " + line(d.fallback));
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
        client === "shadowrocket" ? "enable = true" : null,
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
