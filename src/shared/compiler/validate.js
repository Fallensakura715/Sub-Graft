import YAML from "yaml";
import {
  CLIENTS,
  SINGBOX_DNS_ACTIONS,
  SINGBOX_GROUP_TYPES,
  SINGBOX_ROUTE_ACTIONS,
  excludesSubscriptionNodes,
  lines,
  compatible,
  inferBehavior,
  singboxRuleAction,
  supportsRemoteSubscriptions,
} from "../model.js";
import { isObjectConfig } from "../section-meta.js";
import {
  SINGBOX_REMOVED_OUTBOUND_TYPES,
  compileNodeRegex,
  customRules,
  groupIncludedSubscriptions,
  groupSources,
  members,
  parseJsonc,
  ruleMap,
  sources,
  unique,
  validateConf,
  validateConfigSection,
  validateConfigText,
  validateRuleSourceUrl,
} from "./shared.js";

const SINGBOX_VALID_ACTIONS = new Set(SINGBOX_ROUTE_ACTIONS.map(([a]) => a));
const SINGBOX_VALID_DNS_ACTIONS = new Set(SINGBOX_DNS_ACTIONS.map(([a]) => a));

function isValidPort(val) {
  const p = +val;
  return Number.isInteger(p) && p >= 1 && p <= 65535;
}

function collectGroupTags(c, client, addError) {
  const groupTags = [];
  for (const g of c.groups) {
    if (client === "singbox" && g.type === "custom") {
      try {
        const parsed = parseJsonc(String(g.values || "").trim());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          addError("groups", "自定义出站须为 JSON 对象");
        } else {
          if (SINGBOX_REMOVED_OUTBOUND_TYPES.has(parsed.type)) {
            addError(
              "groups",
              `sing-box 1.13+ 已移除 ${parsed.type} 出站类型，请改用路由规则 action（如 action: "reject"）`,
            );
          }
          const tag = String(parsed.tag || g.name || "").trim();
          if (tag) groupTags.push(tag);
          else addError("groups", "自定义出站缺少 tag");
        }
      } catch (err) {
        addError("groups", "自定义出站 JSON 无效：" + err.message);
      }
      continue;
    }
    groupTags.push(String(g.name || ""));
  }
  return groupTags;
}

function validateXray(c, balancerTags, addError) {
  if (
    balancerTags.some((x) => !x) ||
    new Set(balancerTags).size !== balancerTags.length
  )
    addError("groups", "负载均衡器标签不能为空或重复");
  for (const b of c.balancers || []) {
    const label = "负载均衡器 " + (b.tag || "未命名");
    if (!lines(b.selector).length && !groupIncludedSubscriptions(b).length)
      addError("groups", label + " 缺少节点来源或出站前缀");
    validateNodeFilters(b, label, addError);
  }

  if (c.inbound?.socks && !isValidPort(c.inbound.socksPort))
    addError("inbounds", "SOCKS 端口必须是 1–65535");
  if (c.inbound?.http && !isValidPort(c.inbound.httpPort))
    addError("inbounds", "HTTP 端口必须是 1–65535");
  if (c.inbound?.dnsInbound && !isValidPort(c.inbound.dnsPort))
    addError("inbounds", "DNS 入站端口必须是 1–65535");

  const xrayInTags = [];
  if (c.inbound?.socks)
    xrayInTags.push(String(c.inbound.socksTag || "socks-in").trim());
  if (c.inbound?.http)
    xrayInTags.push(String(c.inbound.httpTag || "http-in").trim());
  if (c.inbound?.tun)
    xrayInTags.push(String(c.inbound.tunTag || "tun-in").trim());
  if (c.inbound?.dnsInbound)
    xrayInTags.push(String(c.inbound.dnsTag || "dns-in").trim());
  for (const item of c.extraInbounds || []) {
    if (item.type === "custom") {
      try {
        const parsed = parseJsonc(String(item.values || "").trim());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          addError("inbounds", "自定义入站须为 JSON 对象");
        else if (parsed.tag) xrayInTags.push(String(parsed.tag).trim());
      } catch (err) {
        addError("inbounds", "自定义入站 JSON 无效：" + err.message);
      }
      continue;
    }
    const tag = String(item.tag || "").trim();
    if (!tag) addError("inbounds", "Xray 入站标签不能为空");
    else xrayInTags.push(tag);
    if (!isValidPort(item.port))
      addError("inbounds", "入站 " + (tag || item.type) + " 端口必须是 1–65535");
  }
  if (
    xrayInTags.some((t) => !t) ||
    new Set(xrayInTags).size !== xrayInTags.length
  )
    addError("inbounds", "Xray 入站标签不能为空或重复");
}

function validateRemoteProviders(c, client, addError) {
  if (!supportsRemoteSubscriptions(client)) return;
  const map = c.remoteProviders;
  if (!map || typeof map !== "object" || Array.isArray(map)) return;
  for (const [subId, opt] of Object.entries(map)) {
    if (!opt || typeof opt !== "object" || opt.enabled === false) continue;
    const label = "远程代理 " + subId;
    if (client === "mihomo") {
      for (const pattern of [opt.filter, opt.excludeFilter]) {
        try {
          compileNodeRegex(pattern);
        } catch (err) {
          addError("groups", label + "：" + err.message);
        }
      }
      if (opt.headers) {
        for (const raw of String(opt.headers).split(/\r?\n/)) {
          const trimmed = raw.trim();
          if (!trimmed) continue;
          if (!/^[^:\r\n]+\s*:/.test(trimmed)) {
            addError("groups", label + " 请求头格式须为 Key: Value：" + trimmed);
          }
        }
      }
    } else if (client === "quantumultx" || client === "loon") {
      if (client === "quantumultx" && opt.serverTagRegex) {
        try {
          compileNodeRegex(opt.serverTagRegex);
        } catch (err) {
          addError("groups", label + "：" + err.message);
        }
      }
      if (opt.extraParams) {
        for (const raw of String(opt.extraParams).split(/\r?\n/)) {
          const trimmed = raw.trim();
          if (!trimmed) continue;
          if (/^\[.*\]$/.test(trimmed) || !/^[^=,\r\n]+\s*=/.test(trimmed)) {
            addError("groups", label + " 额外参数格式须为 key=value：" + trimmed);
          }
        }
      }
    }
  }
}

function validateNodeFilters(group, label, addError) {
  let valid = true;
  for (const pattern of [group.filter, group.excludeFilter]) {
    try {
      compileNodeRegex(pattern);
    } catch (err) {
      valid = false;
      addError("groups", label + "：" + err.message);
    }
  }
  return valid;
}

function validateGroups(c, client, mode, { outboundNameSet, nodeNameSet, remoteSubscriptions }, addError) {
  const isGroupEntry = (g) =>
    client !== "singbox" || SINGBOX_GROUP_TYPES.has(g.type);

  for (const g of c.groups) {
    if (!isGroupEntry(g)) {
      if (
        client === "singbox" &&
        g.type !== "custom" &&
        g.type !== "direct" &&
        String(g.values || "").trim()
      ) {
        try {
          const parsed = parseJsonc(String(g.values).trim());
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            addError("groups", "出站 " + g.name + " 的额外 JSON 须为对象");
          }
        } catch (err) {
          addError(
            "groups",
            "出站 " + g.name + " 的额外 JSON 无效：" + err.message,
          );
        }
      }
      continue;
    }
    const validFilters = validateNodeFilters(g, "策略组 " + g.name, addError);
    if (mode === "full" && g.requireMembers && validFilters && !members(g, c).length)
      addError("groups", "策略组 " + g.name + " 没有可用代理节点");
    if (
      mode === "full" &&
      (client === "singbox" || client === "mihomo") &&
      validFilters &&
      (String(g.filter || "").trim() || String(g.excludeFilter || "").trim())
    ) {
      const selectedMembers = members(g, c);
      const hasProvider = client === "mihomo" &&
        (lines(g.use).length > 0 || groupSources(g, remoteSubscriptions).length > 0);
      if (!selectedMembers.length && !hasProvider)
        addError("groups", "策略组 " + g.name + " 没有匹配的节点或额外成员");
      else if (
        client === "singbox" &&
        g.type === "select" &&
        g.defaultMember &&
        g.defaultMember !== "REJECT" &&
        !selectedMembers.includes(g.defaultMember)
      )
        addError(
          "groups",
          "策略组 " + g.name + " 的默认成员不在筛选结果中：" + g.defaultMember,
        );
    }
    for (const m of g.members || []) {
      if (client === "singbox" && m === "REJECT") {
        addError(
          "groups",
          "sing-box 1.13+ 已移除 block 出站，策略组 " +
            g.name +
            " 不能包含 REJECT 成员；请在分流规则中直接使用 REJECT 动作",
        );
      } else if (!outboundNameSet.has(m) && !nodeNameSet.has(m)) {
        addError("groups", "策略组 " + g.name + " 的成员不存在：" + m);
      }
    }
    if (client === "singbox" && g.defaultMember === "REJECT") {
      addError(
        "groups",
        "sing-box 1.13+ 已移除 block 出站，策略组 " +
          g.name +
          " 的默认成员不能为 REJECT",
      );
    }
  }

  const groupEntryByName = new Map(
    c.groups.filter(isGroupEntry).map((g) => [g.name, g]),
  );
  const visiting = new Set(),
    done = new Set();
  function visit(name) {
    if (visiting.has(name)) {
      addError("groups", "策略组循环引用：" + name);
      return;
    }
    if (done.has(name)) return;
    visiting.add(name);
    for (const m of groupEntryByName.get(name)?.members || [])
      if (groupEntryByName.has(m)) visit(m);
    visiting.delete(name);
    done.add(name);
  }
  for (const name of groupEntryByName.keys()) visit(name);
}

function validateRules(c, client, { outboundNameSet, rulePolicySet }, addError) {
  const singboxDnsTags = new Set(
    client === "singbox" ? (c.dns?.servers || []).map((s) => s.tag) : [],
  );
  for (const r of c.rules.filter((r) => r.enabled)) {
    if (r.type === "custom") {
      try {
        customRules(r, client);
      } catch (error) {
        addError("rules", error.message);
      }
      continue;
    }
    if (client === "singbox") {
      const action = singboxRuleAction(r);
      if (!SINGBOX_VALID_ACTIONS.has(action))
        addError("rules", "规则「" + r.name + "」的动作无效：" + action);
      if (action === "route" && !outboundNameSet.has(r.policy))
        addError("rules", "规则「" + r.name + "」的策略不存在");
      if (
        action === "bypass" &&
        r.policy &&
        r.policy !== "REJECT" &&
        !outboundNameSet.has(r.policy)
      )
        addError("rules", "规则「" + r.name + "」的策略不存在");
      if (
        action === "resolve" &&
        r.resolveServer &&
        !singboxDnsTags.has(r.resolveServer)
      )
        addError(
          "rules",
          "规则「" + r.name + "」的解析服务器不存在：" + r.resolveServer,
        );
    } else if (!rulePolicySet.has(r.policy)) {
      addError("rules", "规则「" + r.name + "」的策略不存在");
    }
    if (r.type === "ruleset" && !r.sources.length)
      addError("rules", "规则「" + r.name + "」尚未选择规则集");
    if (r.type === "native" && !r.nativeRule)
      addError("rules", "原生规则「" + r.name + "」缺少客户端规则对象");
    const allowNoMatcher = client === "singbox" && r.type === "all";
    if (!allowNoMatcher && !["ruleset", "native"].includes(r.type) && !lines(r.values).length)
      addError("rules", "规则「" + r.name + "」缺少匹配值");
    if (!allowNoMatcher && !["ruleset", "native"].includes(r.type) && !ruleMap[r.type])
      addError("rules", "未知规则类型：" + r.type);
    for (const f of r.sources || []) {
      if (!compatible(f, client))
        addError("rules", f.path + " 不适用于 " + CLIENTS[client].name);
      try {
        if (new URL(f.url).protocol !== "https:")
          addError("rules", "规则集地址须使用 HTTPS");
      } catch {
        addError("rules", "规则集 URL 无效");
      }
      if (
        client === "mihomo" &&
        f.ext === "mrs" &&
        (f.behavior || inferBehavior(f.path)) === "classical"
      )
        addError("rules", "MRS 必须指定 domain 或 ipcidr 类型：" + f.path);
    }
    if (
      r.type === "port" &&
      lines(r.values).some(
        (x) =>
          !/^\d+(?:-\d+)?$/.test(x) ||
          x.split("-").some((p) => +p < 1 || +p > 65535),
      )
    )
      addError("rules", "端口规则每行填写一个 1–65535 的整数");
    if (r.type === "process_name" && !["mihomo", "singbox"].includes(client))
      addError("rules", "当前客户端不支持可视化进程规则");
  }
}

function validateMihomoInbounds(c, addError) {
  if (c.inbound?.mixed && !isValidPort(c.inbound.port))
    addError("inbounds", "Mixed 端口必须是 1–65535");
  for (const [k, label] of [
    ["httpPort", "HTTP"],
    ["socksPort", "SOCKS5"],
    ["redirPort", "Redir"],
    ["tproxyPort", "TProxy"],
  ]) {
    const val = c.inbound?.[k];
    if (val !== "" && val !== undefined && val !== null && !isValidPort(val))
      addError("inbounds", label + " 端口必须是 1–65535");
  }
  const listenerNames = [];
  for (const item of c.listeners || []) {
    if (item.type === "custom") {
      try {
        const parsed = YAML.parse(String(item.values || "").trim());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          addError("inbounds", "自定义监听入站须为 YAML 对象");
        else if (parsed.name) listenerNames.push(String(parsed.name).trim());
      } catch (err) {
        addError("inbounds", "自定义监听入站 YAML 无效：" + err.message);
      }
      continue;
    }
    const name = String(item.name || "").trim();
    if (!name) addError("inbounds", "监听入站名称不能为空");
    else listenerNames.push(name);
    if (!isValidPort(item.port))
      addError(
        "inbounds",
        "监听入站 " + (name || item.type) + " 端口必须是 1–65535",
      );
    if (item.type === "tunnel" && !String(item.target || "").trim())
      addError("inbounds", "Tunnel 入站 " + (name || "") + " 缺少转发目标 target");
  }
  if (new Set(listenerNames).size !== listenerNames.length)
    addError("inbounds", "监听入站名称不能重复");
}

function validateSingboxInbounds(c, addError) {
  const sbTags = [];
  for (const item of c.inbounds || []) {
    if (item.type === "custom") {
      try {
        const parsed = parseJsonc(String(item.values || "").trim());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          addError("inbounds", "自定义入站须为 JSON 对象");
        else {
          if (parsed.type === "tun" && "stack" in parsed)
            addError(
              "inbounds",
              "请删除自定义 TUN 入站中的 stack，1.15 模板不输出该字段",
            );
          if (parsed.tag) sbTags.push(String(parsed.tag).trim());
        }
      } catch (err) {
        addError("inbounds", "自定义入站 JSON 无效：" + err.message);
      }
      continue;
    }
    const tag = String(item.tag || "").trim();
    if (!tag) addError("inbounds", "入站标签不能为空");
    else sbTags.push(tag);
    if (item.type !== "tun" && !isValidPort(item.port))
      addError(
        "inbounds",
        "入站 " + (tag || item.type) + " 端口必须是 1–65535",
      );
  }
  if (new Set(sbTags).size !== sbTags.length)
    addError("inbounds", "入站标签不能重复");
}

function validateSingboxDnsAndRefs(c, outboundNameSet, addError, addWarning) {
  const tags = c.dns.servers.map((s) => s.tag);
  const dnsServerTags = new Set(tags);
  const dnsServerByTag = new Map(c.dns.servers.map((s) => [s.tag, s]));
  if (
    !tags.length ||
    tags.some((x) => !x) ||
    dnsServerTags.size !== tags.length
  )
    addError("dns", "DNS 服务器标签不能为空或重复");
  if (!dnsServerTags.has(c.dns.final)) addError("dns", "DNS 默认服务器不存在");
  for (const s of c.dns.servers) {
    if (s.type === "fakeip" && !s.inet4 && !s.inet6)
      addError("dns", "FakeIP 至少填写一个地址段");
    if (!["fakeip", "local", "hosts", "dhcp"].includes(s.type) && !s.server)
      addError("dns", "DNS 服务器 " + s.tag + " 缺少地址");
    if (s.resolver && (!dnsServerTags.has(s.resolver) || s.resolver === s.tag))
      addError("dns", "DNS 解析器不存在或引用自身：" + s.tag);
    if (s.detour && !outboundNameSet.has(s.detour))
      addError("dns", "DNS detour 策略不存在：" + s.detour);
  }
  for (const r of c.dns.rules) {
    if (r.type === "custom") {
      try {
        customRules(r, "singbox");
      } catch (error) {
        addError("dns", error.message);
      }
      continue;
    }
    if (r.action && !SINGBOX_VALID_DNS_ACTIONS.has(r.action))
      addError("dns", "DNS 规则的动作无效：" + r.action);
    const dnsAction = r.action || "route";
    if (dnsAction === "route" && !dnsServerTags.has(r.server))
      addError("dns", "DNS 规则的目标服务器不存在");
    if (r.type === "native") {
      if (!r.nativeRule) addError("dns", "DNS 原生规则缺少客户端规则对象");
    } else if (!lines(r.values).length) {
      addError("dns", "DNS 规则缺少匹配内容");
    }
  }
  const hasFakeipRuleRef = c.dns.rules.some((r) => {
    if (r.type === "custom") {
      try {
        return customRules(r, "singbox").some(
          (item) =>
            (!item.action || item.action === "route") &&
            dnsServerByTag.get(item.server)?.type === "fakeip",
        );
      } catch {
        return false;
      }
    }
    return (
      (!r.action || r.action === "route") &&
      dnsServerByTag.get(r.server)?.type === "fakeip"
    );
  });
  if (c.dns.servers.some((s) => s.type === "fakeip") && !hasFakeipRuleRef)
    addWarning("dns", "FakeIP 服务器尚未被 DNS 规则引用。");
  if (c.general?.ntpEnabled && c.general?.ntpDetour && !outboundNameSet.has(c.general.ntpDetour))
    addError("general", "NTP 出站策略不存在：" + c.general.ntpDetour);
  if (
    c.general?.ntpEnabled &&
    c.general?.ntpDomainResolver &&
    !dnsServerTags.has(c.general.ntpDomainResolver)
  )
    addError("general", "NTP 域名解析器不存在：" + c.general.ntpDomainResolver);
  if (
    c.route?.defaultDomainResolver &&
    !dnsServerTags.has(c.route.defaultDomainResolver)
  )
    addError("rules", "默认域名解析器不存在：" + c.route.defaultDomainResolver);
  if (c.panel?.enabled && c.panel?.downloadDetour && !outboundNameSet.has(c.panel.downloadDetour))
    addError("panel", "面板下载出站策略不存在：" + c.panel.downloadDetour);
  if (!outboundNameSet.has(c.ruleDownload || "PROXY"))
    addError("rules", "规则下载策略不存在");
}

export function validate(c, client, mode, { remoteSubscriptions = [] } = {}) {
  const issueMap = new Map();
  const warningMap = new Map();
  const addError = (section, message) => {
    const text = String(message);
    if (!issueMap.has(text)) issueMap.set(text, { message: text, section });
  };
  const addWarning = (section, message) => {
    const text = String(message);
    if (!warningMap.has(text)) warningMap.set(text, { message: text, section });
  };

  if (!c.templateId)
    addError("convert", "请先选择现成模板或创建自定义模板。");
  if (
    mode === "full" &&
    client !== "xray" &&
    !excludesSubscriptionNodes(client, c) &&
    !c.nodes?.length &&
    !remoteSubscriptions.length
  )
    addWarning("preview", "当前尚未导入或获取订阅节点，已生成不含节点的完整配置。");

  const groups = collectGroupTags(c, client, addError);
  const balancerTags = (c.balancers || []).map((b) => String(b.tag || "").trim());
  const nodeNames = c.nodes.map((n) => n.name || n.tag);
  const nodeNameSet = new Set(nodeNames);
  const outboundNames =
    client === "xray"
      ? unique([
          "PROXY",
          "DIRECT",
          "REJECT",
          "dns-out",
          ...balancerTags.filter(Boolean),
          ...nodeNames.filter(Boolean),
        ])
      : client === "singbox"
        ? unique([...groups.filter(Boolean), "DIRECT"])
        : !isObjectConfig(client)
          ? unique([...groups, "PROXY", "DIRECT", "REJECT"])
          : [...groups, "DIRECT", "REJECT"];
  const outboundNameSet = new Set(outboundNames);
  const rulePolicies =
    client === "singbox" ? [...outboundNames, "REJECT"] : outboundNames;
  const rulePolicySet = new Set(rulePolicies);

  if (groups.some((x) => !x.trim()) || new Set(groups).size !== groups.length)
    addError("groups", "策略组名称不能为空或重复");
  if (
    c.groups.some(
      (g) =>
        g.type !== "custom" &&
        (g.name === "REJECT" ||
          (g.name === "DIRECT" && !(client === "singbox" && g.type === "direct"))),
    )
  )
    addError("groups", "DIRECT / REJECT 是保留策略");
  if (
    nodeNameSet.size !== nodeNames.length ||
    (client !== "xray" && nodeNames.some((n) => rulePolicySet.has(n)))
  )
    addError("convert", "节点名称重复或与策略组冲突");

  if (client === "xray") validateXray(c, balancerTags, addError);

  if (client === "singbox" && c.final === "REJECT")
    addError(
      "rules",
      "sing-box 1.13+ 已移除 block 出站，兜底策略不能为 REJECT",
    );
  else if (!outboundNameSet.has(c.final))
    addError("rules", "兜底策略不存在：" + c.final);

  validateGroups(c, client, mode, { outboundNameSet, nodeNameSet, remoteSubscriptions }, addError);
  validateRemoteProviders(c, client, addError);
  for (const file of sources(c)) {
    try {
      validateRuleSourceUrl(file.url);
    } catch (err) {
      addError("rules", err.message);
    }
  }
  validateRules(c, client, { outboundNameSet, rulePolicySet }, addError);

  if (client === "mihomo") validateMihomoInbounds(c, addError);
  if (client === "singbox") {
    validateSingboxInbounds(c, addError);
    validateSingboxDnsAndRefs(c, outboundNameSet, addError, addWarning);
  }

  if (c.panel?.enabled && client !== "xray" && !c.panel.secret)
    addWarning("panel", "面板 token 为空，请限制为本机访问或填写 token。");

  if (c.mitm?.enabled) {
    const hasMitmExtensions = (c.nativeExtensionEntries?.mitm || []).some((entry) =>
      String(entry?.values || "").trim(),
    );
    if (!lines(c.mitm.hostname).length && !hasMitmExtensions)
      addError("mitm", "MITM 主机名不能为空");
    if (!c.mitm.p12 || !c.mitm.passphrase)
      addWarning(
        "mitm",
        "MITM 证书未完整填写，请在客户端生成、配置并信任证书。",
      );
  }
  if (mode === "template")
    addWarning("preview", "无订阅节点的基础模板：生成完整配置前需填充节点。");
  for (const w of c.nodeWarnings || []) addWarning("convert", w);

  const errorDetails = [...issueMap.values()];
  const warningDetails = [...warningMap.values()];
  return {
    errors: errorDetails.map((item) => item.message),
    errorDetails,
    warnings: warningDetails.map((item) => item.message),
    warningDetails,
  };
}

export function validateEditor({ client, scope, text, section = "" } = {}) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error("未知客户端");
  let errors = [];
  if (scope === "section-preview") {
    errors = validateConfigSection(client, String(section || ""), String(text || "")).errors;
  } else if (scope === "rule") {
    try {
      customRules({ name: "自定义配置", values: String(text || "") }, client);
    } catch (error) {
      errors = [error.message];
    }
  } else if (scope === "dns-rule") {
    try {
      const value = parseJsonc(String(text || ""));
      if (
        !(Array.isArray(value)
          ? value.every((item) => item && typeof item === "object" && !Array.isArray(item))
          : value && typeof value === "object" && !Array.isArray(value))
      ) {
        throw Error("JSON DNS 规则须为对象或对象数组");
      }
    } catch (error) {
      errors = [error.message];
    }
  } else if (scope === "fragment") {
    const trimmed = String(text || "").trim();
    try {
      if (!trimmed) throw Error("配置片段不能为空");
      if (isObjectConfig(client)) {
        const value = client === "mihomo" ? YAML.parse(trimmed) : parseJsonc(trimmed);
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          throw Error("配置片段必须是对象");
        }
      } else {
        validateConf(trimmed);
      }
    } catch (error) {
      errors = [error.message];
    }
  } else {
    errors = validateConfigText(client, String(text || "")).errors;
  }
  return { errors };
}

const PUBLISHED_TOP_KEYS = {
  mihomo: new Set([
    "proxies", "proxy-providers", "proxy-groups", "rules", "rule-providers",
    "dns", "mode", "allow-lan", "bind-address", "mixed-port", "port",
    "socks-port", "redir-port", "tproxy-port", "listeners", "tun", "profile",
  ]),
  singbox: new Set([
    "outbounds", "inbounds", "route", "dns", "log", "experimental", "ntp", "endpoints",
  ]),
  xray: new Set([
    "outbounds", "inbounds", "routing", "dns", "log", "policy", "stats", "api", "fakedns",
  ]),
};

const PUBLISHED_INI_SECTIONS = {
  quantumultx: new Set([
    "general", "dns", "policy", "server_local", "server_remote",
    "filter_local", "filter_remote", "rewrite_local", "rewrite_remote", "mitm",
  ]),
  loon: new Set([
    "general", "proxy", "remote proxy", "remote filter", "proxy group",
    "rule", "remote rule", "host", "rewrite", "mitm", "script",
  ]),
  shadowrocket: new Set([
    "general", "proxy", "proxy group", "rule", "host", "url rewrite", "mitm",
  ]),
};

function assertHttpUrl(value, label) {
  let parsed;
  try {
    parsed = new URL(String(value || "").trim());
  } catch {
    throw Error(label + "地址无效");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw Error(label + "须使用 HTTP 或 HTTPS");
  }
}

export function validatePublishedArtifact(client, text) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error("未知客户端");
  if (typeof text !== "string" || !text.trim()) {
    throw Error("发布的配置内容不能为空");
  }
  if (client === "mihomo") {
    let parsed;
    try {
      parsed = YAML.parse(text);
    } catch (err) {
      throw Error("Mihomo 配置 YAML 语法无效：" + err.message);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw Error("Mihomo 配置顶层必须是 YAML 对象");
    }
    if (!Object.keys(parsed).some((key) => PUBLISHED_TOP_KEYS.mihomo.has(key))) {
      throw Error("Mihomo 配置缺少有效字段");
    }
    if (
      parsed["rule-providers"] &&
      typeof parsed["rule-providers"] === "object" &&
      !Array.isArray(parsed["rule-providers"])
    ) {
      for (const provider of Object.values(parsed["rule-providers"])) {
        if (provider && typeof provider === "object" && provider.url !== undefined) {
          validateRuleSourceUrl(provider.url);
        }
      }
    }
    if (
      parsed["proxy-providers"] &&
      typeof parsed["proxy-providers"] === "object" &&
      !Array.isArray(parsed["proxy-providers"])
    ) {
      for (const provider of Object.values(parsed["proxy-providers"])) {
        if (provider && typeof provider === "object" && provider.url !== undefined) {
          assertHttpUrl(provider.url, "远程订阅");
        }
      }
    }
  } else if (client === "singbox" || client === "xray") {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw Error(CLIENTS[client].name + " 配置必须是严格 JSON：" + err.message);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw Error(CLIENTS[client].name + " 配置顶层必须是 JSON 对象");
    }
    if (!Object.keys(parsed).some((key) => PUBLISHED_TOP_KEYS[client].has(key))) {
      throw Error(CLIENTS[client].name + " 配置缺少有效字段");
    }
    if (client === "singbox") {
      if (
        Array.isArray(parsed.inbounds) &&
        parsed.inbounds.some((item) => item?.type === "tun" && "stack" in item)
      ) {
        throw Error("sing-box 1.15 TUN 入站不能包含 stack 字段");
      }
      if (Array.isArray(parsed.outbounds)) {
        const removed = parsed.outbounds.find((item) =>
          SINGBOX_REMOVED_OUTBOUND_TYPES.has(item?.type),
        );
        if (removed) {
          throw Error(`sing-box 1.13+ 已移除 ${removed.type} 出站类型`);
        }
      }
      if (Array.isArray(parsed.route?.rule_set)) {
        for (const entry of parsed.route.rule_set) {
          if (entry && typeof entry === "object" && entry.url !== undefined) {
            validateRuleSourceUrl(entry.url);
          }
        }
      }
    }
  } else {
    const sections = validateConf(text);
    const allowed = PUBLISHED_INI_SECTIONS[client];
    const entries = Object.entries(sections);
    if (!entries.some(([name]) => allowed.has(name.toLowerCase()))) {
      throw Error(CLIENTS[client].name + " 配置缺少有效配置段");
    }
    for (const [name, list] of entries) {
      const lower = name.toLowerCase();
      if (client === "quantumultx" && lower === "filter_remote") {
        for (const rawLine of list) {
          const url = rawLine.split(",")[0]?.trim();
          if (url) validateRuleSourceUrl(url);
        }
      } else if (client === "loon" && lower === "remote rule") {
        for (const rawLine of list) {
          const url = rawLine.split(",")[0]?.trim();
          if (url) validateRuleSourceUrl(url);
        }
      } else if (client === "shadowrocket" && lower === "rule") {
        for (const rawLine of list) {
          const parts = rawLine.split(",");
          if (/^rule-set$/i.test(parts[0]?.trim() || "") && parts[1]?.trim()) {
            validateRuleSourceUrl(parts[1].trim());
          }
        }
      } else if (client === "quantumultx" && lower === "server_remote") {
        for (const rawLine of list) {
          const url = rawLine.split(",")[0]?.trim();
          if (url) assertHttpUrl(url, "远程订阅");
        }
      } else if (client === "loon" && lower === "remote proxy") {
        for (const rawLine of list) {
          const eq = rawLine.indexOf("=");
          if (eq >= 0) {
            const url = rawLine.slice(eq + 1).split(",")[0]?.trim();
            if (url) assertHttpUrl(url, "远程订阅");
          }
        }
      }
    }
  }
  return {
    text: text.trimEnd() + "\n",
    extension: CLIENTS[client].ext,
  };
}
