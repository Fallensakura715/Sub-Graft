import { normalizeList, inlineNormalizedList } from "../rule-adapter.mjs";
import {
  CLIENTS,
  SUBSCRIPTION_ALL_ID,
  SUBSCRIPTION_MANUAL_ID,
  isEntryEnabled,
  lines,
} from "../../shared/model.js";
import {
  atom,
  customRules,
  groupIncludedSubscriptions,
  line,
  members,
  optInt,
  parseDurationSeconds,
  ruleMap,
  sectionError,
} from "./shared.mjs";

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
        throw sectionError("rules", "暂不支持的 Quantumult X 规则：" + t);
      return map[t.toUpperCase()] + "," + v + "," + policy;
    });
}

function remoteNodeFilter(g) {
  const nativeFilter = (g.sourceMeta || [])
    .find((value) => /^server-tag-regex\s*=/i.test(value))
    ?.replace(/^server-tag-regex\s*=/i, "");
  const include = String(g.filter || nativeFilter || "").trim();
  const exclude = String(g.excludeFilter || "").trim();
  if (!exclude) return include;
  const scoped = (pattern) => pattern.replace(/^\(\?([ims]+)\)(.*)$/s, "(?$1:$2)");
  return "^" + (include ? "(?=.*(?:" + scoped(include) + "))" : "") +
    "(?!.*(?:" + scoped(exclude) + ")).*$";
}

function buildIniGroupLine(
  g, c, q, policy,
  { allowEmpty = false, remote = [], addLoonFilter, filterTag } = {},
) {
  const subIds = groupIncludedSubscriptions(g);
  const selected = subIds.includes(SUBSCRIPTION_ALL_ID)
    ? remote
    : subIds.flatMap((id) => remote.filter((source) => source.id === id));
  const metaList = [...(g.sourceMeta || [])];
  const filter = remoteNodeFilter(g);
  const mem = members(g, c).map(policy);
  const hasRegex = q && metaList.some((x) => /^(resource|server)-tag-regex=/i.test(x));
  const hasSubs = subIds.length > 0;
  const hasRemoteMembers = selected.length > 0;
  if (selected.length && !q) {
    const labels = selected.map((source) => source.tag);
    if (filter) {
      addLoonFilter(filterTag + " = NameRegex," + labels.join(",") +
        ',FilterKey="' + line(filter, "节点过滤表达式").replaceAll('"', '\\"') + '"');
      mem.unshift(filterTag);
    } else {
      mem.unshift(...labels);
    }
  }
  if (!mem.length && hasSubs && !hasRegex && !hasRemoteMembers)
    mem.push(q ? "proxy" : "PROXY");
  if (!mem.length && !hasRegex && !hasRemoteMembers && !allowEmpty)
    throw sectionError("groups", "策略组 " + g.name + " 没有成员");
  const intervalSec = parseDurationSeconds(g.interval);
  if (q) {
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
    if (selected.length) {
      const tags = selected.map(({ tag }) => tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      setMeta("resource-tag-regex", "^(?:" + tags.join("|") + ")$");
      if (filter) setMeta("server-tag-regex", line(filter, "节点过滤表达式").replaceAll(",", "\\x2C"));
    }
    if (g.type !== "select") {
      if (intervalSec !== undefined) setMeta("check-interval", intervalSec);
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
    (mem.length ? ", " + mem.join(", ") : "") +
    (g.type === "select"
      ? ""
      : ", url=" +
        line(g.url) +
        ", interval=" +
        (intervalSec ?? 300) +
        (g.type === "url-test" && optInt(g.tolerance) !== undefined
          ? ", tolerance=" + optInt(g.tolerance)
          : ""))
  );
}

function buildIniRuleLines(r, client, q, policy, resolved, { disabled = false } = {}) {
  const inline = [],
    remote = [];
  if (r.type === "custom") {
    try {
      inline.push(...customRules(r, client));
    } catch (err) {
      if (!disabled) throw err;
      for (const rawLine of String(r.values || "")
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean)) {
        inline.push(rawLine);
      }
    }
    return { inline, remote };
  }
  const target = policy(r.policy || "DIRECT");
  if (r.type === "ruleset") {
    for (const f of r.sources || []) {
      if (q && f.iosNative) {
        const raw = String(f.raw || f.url),
          tag = f.tag || r.name,
          value = /force-policy\s*=/i.test(raw)
            ? raw.replace(
                /((?:^|,)\s*force-policy\s*=\s*)[^,]+/i,
                "$1" + target,
              )
            : raw + ", force-policy=" + target;
        remote.push(
          tag
            ? /(?:^|,)\s*tag\s*=/i.test(value)
              ? value.replace(
                  /((?:^|,)\s*tag\s*=\s*)[^,]+/i,
                  (_, prefix) => prefix + tag,
                )
              : value + ", tag=" + tag
            : value,
        );
        continue;
      }
      if (resolved[f.url] === undefined) {
        if (disabled) {
          if (q) {
            remote.push(
              f.url +
                ", tag=" +
                (f.tag || r.name || "ruleset") +
                ", force-policy=" +
                target,
            );
          } else {
            inline.push(
              "RULE-SET," + (f.tag || f.name || f.url) + "," + target,
            );
          }
          continue;
        }
        throw sectionError("rules", "输出前需要加载规则集内容");
      }
      const normalized = normalizeList(resolved[f.url]);
      const entries = q
        ? convertListToQX(normalized, target)
        : inlineNormalizedList(normalized, target);
      for (const entry of entries) inline.push(entry);
    }
    return { inline, remote };
  }
  if (q && r.type === "native" && r.nativeRule?.raw) {
    const parts = r.nativeRule.raw.split(",");
    parts[parts.length - 1] = target;
    inline.push(parts.join(","));
    return { inline, remote };
  }
  if (r.type === "native") {
    if (disabled) {
      if (r.nativeRule?.raw) inline.push(String(r.nativeRule.raw));
      return { inline, remote };
    }
    throw sectionError(
      "rules",
      "「" +
        r.name +
        "」是 Quantumult X 原生规则，无法无损转换为 " +
        CLIENTS[client].name +
        "。",
    );
  }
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
    if (!kind) {
      if (disabled) {
        inline.push(r.type + "," + value + "," + target);
        continue;
      }
      throw sectionError("rules", "当前客户端不支持规则类型：" + r.type);
    }
    inline.push(
      kind +
        "," +
        atom(value, "规则值") +
        "," +
        atom(target, "策略") +
        (!q && r.type === "ip_cidr" ? ",no-resolve" : ""),
    );
  }
  return { inline, remote };
}

export function iniConfig(c, client, resolved, rawConfig = null, remoteSubscriptions = []) {
  const q = client === "quantumultx",
    s = {},
    d = c.dns,
    m = c.mitm,
    gen = c.general || {},
    put = (k, v) =>
      (s[k] = v.filter((x) => x !== null && x !== undefined && x !== "")),
    policy = (x) =>
      q ? (x === "DIRECT" ? "direct" : x === "REJECT" ? "reject" : x) : x;
  const remoteIds = new Set(remoteSubscriptions.map(({ id }) => id).filter(Boolean));
  const localNodes = c.nodes.filter((node) => {
    const ids = node?._subIds || (node?._subId ? [node._subId] : []);
    return ids.includes(SUBSCRIPTION_MANUAL_ID) || !ids.some((id) => remoteIds.has(id));
  });
  const native = localNodes.map((n) => n._native || "").filter(Boolean);
  if (native.length !== localNodes.length)
    throw sectionError("convert", "节点格式不匹配，请为当前客户端重新获取");

  const usedNames = new Set([
    ...c.groups.map((group) => group.name),
    ...localNodes.map((node) => node?.name || node?.tag),
    ...(!q ? ["DIRECT", "REJECT"] : []),
  ]);
  function availableTag(base) {
    let tag = base;
    for (let suffix = 2; usedNames.has(tag); suffix++) tag = base + "-" + suffix;
    usedNames.add(tag);
    return tag;
  }
  const remoteProxies = remoteSubscriptions.map((source, index) => {
    const name = line(source.name || source.id, "订阅名称").trim() || "订阅 " + (index + 1);
    const label = name.replaceAll(",", "，").replaceAll("=", "＝");
    const tag = !q && /^(?:[#;\[]|\/\/)/.test(label) ? "订阅 " + label : label;
    return { ...source, tag: availableTag(tag) };
  });
  const remoteFilters = [];
  const localConfig = { ...c, nodes: localNodes };
  const groups = [];
  for (const [idx, g] of (rawConfig ? rawConfig.groups || [] : c.groups).entries()) {
    const active = rawConfig ? isEntryEnabled(rawConfig, "groups", g, idx) : true;
    const groupOptions = {
      remote: remoteProxies,
      addLoonFilter: (value) => remoteFilters.push(active ? value : "# " + value),
      filterTag: availableTag("Studio-Filter-" + (idx + 1)),
    };
    if (active) {
      groups.push(buildIniGroupLine(g, localConfig, q, policy, groupOptions));
    } else {
      try {
        groups.push("# " + buildIniGroupLine(g, localConfig, q, policy, { ...groupOptions, allowEmpty: true }));
      } catch {
        groups.push("# " + String(g?.name || g?.type || "group"));
      }
    }
  }

  const inline = [],
    remote = [];
  for (const [idx, r] of (rawConfig ? rawConfig.rules || [] : c.rules).entries()) {
    const active = rawConfig
      ? isEntryEnabled(rawConfig, "rules", r, idx)
      : r.enabled !== false;
    if (active) {
      const built = buildIniRuleLines(r, client, q, policy, resolved);
      for (const item of built.inline) inline.push(item);
      for (const item of built.remote) remote.push(item);
    } else {
      try {
        const built = buildIniRuleLines(r, client, q, policy, resolved, {
          disabled: true,
        });
        for (const item of built.inline) inline.push("# " + item);
        for (const item of built.remote) remote.push("# " + item);
      } catch {
        const fallback = String(r?.values || r?.name || "").trim();
        if (fallback) {
          for (const rawLine of fallback.split(/\r?\n/)) {
            if (rawLine.trim()) inline.push("# " + rawLine.trim());
          }
        }
      }
    }
  }
  inline.push((q ? "final," : "FINAL,") + policy(c.final));
  const csv = (v) => lines(v).join(", ");

  const disabledMitmHosts =
    rawConfig && m.enabled
      ? lines(rawConfig.mitm?.hostname).filter(
          (item, idx) => !isEntryEnabled(rawConfig, "mitm.hostnames", item, idx),
        )
      : [];

  if (q) {
    put("general", [
      "server_check_url = " +
        line(gen.serverCheckUrl || "https://www.gstatic.com/generate_204"),
      optInt(gen.serverCheckTimeout) !== undefined
        ? "server_check_timeout = " + optInt(gen.serverCheckTimeout)
        : null,
      gen.networkCheckUrl
        ? "network_check_url = " + line(gen.networkCheckUrl)
        : null,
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
        ? "udp_policy_not_supported_behavior = " +
          line(gen.udpPolicyNotSupportedBehavior)
        : null,
      gen.fallbackUdpPolicy
        ? "fallback_udp_policy = " + line(gen.fallbackUdpPolicy)
        : null,
      gen.icmpAutoReply ? "icmp_auto_reply = true" : null,
      csv(gen.dnsExclusionList)
        ? "dns_exclusion_list = " + csv(gen.dnsExclusionList)
        : null,
      csv(gen.excludedRoutes)
        ? "excluded_routes = " + csv(gen.excludedRoutes)
        : null,
      gen.udpWhitelist ? "udp_whitelist = " + line(gen.udpWhitelist) : null,
      gen.udpDropList ? "udp_drop_list = " + line(gen.udpDropList) : null,
      gen.ssidSuspendedList
        ? "ssid_suspended_list = " + line(gen.ssidSuspendedList)
        : null,
      gen.enhancedCompatibilitySsidList
        ? "enhanced_compatibility_ssid_list = " +
          line(gen.enhancedCompatibilitySsidList)
        : null,
    ]);
    const qxDnsServerLines = rawConfig
      ? lines(rawConfig.dns?.servers).map((x, idx) =>
          isEntryEnabled(rawConfig, "dns.textServers:dns.servers", x, idx)
            ? "server = " + line(x)
            : "# server = " + line(x),
        )
      : lines(d.servers).map((x) => "server = " + line(x));
    put("dns", [
      d.noSystem ? "no-system" : null,
      d.noIpv6 ? "no-ipv6" : null,
      d.preferDoh3 ? "prefer-doh3" : null,
      ...qxDnsServerLines,
      d.doh ? "doh-server = " + line(d.doh) : null,
      d.doq ? "doq-server = " + line(d.doq) : null,
      csv(d.circumventIpv4)
        ? "circumvent-ipv4-answer = " + csv(d.circumventIpv4)
        : null,
      csv(d.circumventIpv6)
        ? "circumvent-ipv6-answer = " + csv(d.circumventIpv6)
        : null,
      ...String(d.policies || "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
    ]);
    put("policy", groups);
    put("server_local", native);
    if (remoteProxies.length)
      put("server_remote", remoteProxies.map(({ url, tag }) => url + ", tag=" + tag + ", enabled=true"));
    put("filter_local", inline);
    put("filter_remote", remote);
    put("rewrite_local", m.rewrite.split("\n"));
    if (m.enabled)
      put("mitm", [
        "hostname = " + (lines(m.hostname).join(", ") || "*.example.com"),
        ...disabledMitmHosts.map((h) => "# hostname = " + line(h)),
        m.skipCertVerify ? "skip-server-cert-verify = true" : null,
        m.passphrase ? "passphrase = " + line(m.passphrase) : null,
        m.p12 ? "p12 = " + line(m.p12) : null,
      ]);
  } else {
    const disabledDnsServers = rawConfig
      ? lines(rawConfig.dns?.servers).filter(
          (x, idx) =>
            !isEntryEnabled(rawConfig, "dns.textServers:dns.servers", x, idx),
        )
      : [];
    const dnsServerValue = line(d.servers).trim();
    const general =
      client === "loon"
        ? [
            ...(dnsServerValue ? ["dns-server = " + dnsServerValue] : []),
            ...disabledDnsServers.map((x) => "# dns-server = " + line(x)),
            "ip-mode = " + (d.ipMode || "v4-only"),
          ]
        : [
            ...(dnsServerValue ? ["dns-server = " + dnsServerValue] : []),
            ...disabledDnsServers.map((x) => "# dns-server = " + line(x)),
            "ipv6 = " + c.ipv6,
          ];
    if (client === "loon") {
      if (d.doh) general.push("doh-server = " + line(d.doh));
      if (d.doq) general.push("doq-server = " + line(d.doq));
      if (gen.allowUdpProxy === false) general.push("allow-udp-proxy = false");
      if (gen.allowWifiAccess) {
        general.push("allow-wifi-access = true");
        if (optInt(gen.wifiHttpPort) !== undefined)
          general.push("wifi-access-http-port = " + optInt(gen.wifiHttpPort));
        if (optInt(gen.wifiSocksPort) !== undefined)
          general.push(
            "wifi-access-socket5-port = " + optInt(gen.wifiSocksPort),
          );
      }
      if (gen.disableStun) general.push("disable-stun = true");
      if (gen.enableDnsHijack) general.push("enable-dns-hijack = true");
      if (gen.proxyTestUrl)
        general.push("proxy-test-url = " + line(gen.proxyTestUrl));
      if (gen.internetTestUrl)
        general.push("internet-test-url = " + line(gen.internetTestUrl));
      if (optInt(gen.testTimeout) !== undefined)
        general.push("test-timeout = " + optInt(gen.testTimeout));
      if (gen.resourceParser)
        general.push("resource-parser = " + line(gen.resourceParser));
      if (gen.ssidTrigger)
        general.push("ssid-trigger = " + line(gen.ssidTrigger));
      if (csv(gen.skipProxy)) general.push("skip-proxy = " + csv(gen.skipProxy));
      if (csv(gen.bypassTun)) general.push("bypass-tun = " + csv(gen.bypassTun));
      if (csv(gen.realIp)) general.push("real-ip = " + csv(gen.realIp));
    }
    if (client === "shadowrocket") {
      if (d.fallback) general.push("fallback-dns-server = " + line(d.fallback));
      if (rawConfig) {
        for (const [idx, x] of lines(rawConfig.dns?.fallback).entries()) {
          if (!isEntryEnabled(rawConfig, "dns.textServers:dns.fallback", x, idx))
            general.push("# fallback-dns-server = " + line(x));
        }
      }
      if (d.dnsFallbackSystem) general.push("dns-fallback-system = true");
      if (d.dnsDirectSystem) general.push("dns-direct-system = true");
      if (d.dnsDirectFallbackProxy)
        general.push("dns-direct-fallback-proxy = true");
      if (gen.preferIpv6) general.push("prefer-ipv6 = true");
      if (gen.bypassSystem === false) general.push("bypass-system = false");
      if (gen.icmpAutoReply === false) general.push("icmp-auto-reply = false");
      if (gen.alwaysRejectUrlRewrite)
        general.push("always-reject-url-rewrite = true");
      if (gen.useLocalHostItemForProxy)
        general.push("use-local-host-item-for-proxy = true");
      if (gen.proxyTestUrl)
        general.push("proxy-test-url = " + line(gen.proxyTestUrl));
      if (gen.internetTestUrl)
        general.push("internet-test-url = " + line(gen.internetTestUrl));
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
      if (csv(gen.alwaysRealIp))
        general.push("always-real-ip = " + csv(gen.alwaysRealIp));
      if (csv(gen.dnsHijack)) general.push("dns-hijack = " + csv(gen.dnsHijack));
      if (csv(gen.privateIpAnswer))
        general.push("private-ip-answer = " + csv(gen.privateIpAnswer));
    }
    put("General", general);
    put("Proxy", native);
    if (remoteProxies.length)
      put("Remote Proxy", remoteProxies.map(({ url, tag }) => tag + " = " + url + ", enabled=true"));
    put("Proxy Group", groups);
    put("Rule", inline);
    if (remoteFilters.length) put("Remote Filter", remoteFilters);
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
        ...disabledMitmHosts.map((h) => "# hostname = " + line(h)),
      ]);
  }
  return (
    Object.entries(s)
      .map(([k, v]) => "[" + k + "]\n" + v.join("\n"))
      .join("\n\n") + "\n"
  );
}
