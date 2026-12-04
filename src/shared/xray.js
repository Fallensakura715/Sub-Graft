import { getLocale, tx } from "./i18n.js";
import { isEntryEnabled, lines } from "./model.js";
import {
  addArrayComment,
  addMapComment,
  groupIncludedSubscriptions,
  matchGroupNodes,
  optInt,
  parseHostsMap,
  parseJsonc,
  sectionError,
  shiftArrayComments,
} from "./compiler/shared.js";

export const XRAY_NON_PROXY_PROTOCOLS = new Set([
  "freedom",
  "blackhole",
  "dns",
  "loopback",
]);

function buildXrayBalancer(b, selector = lines(b.selector)) {
  return {
    tag: String(b.tag || "").trim(),
    selector,
    strategy: { type: b.strategy || "random" },
    ...(String(b.fallbackTag || "").trim()
      ? { fallbackTag: String(b.fallbackTag).trim() }
      : {}),
  };
}

function buildXrayBalancers(config, rawConfig, outbounds, { mode, comments, locale = getLocale() }) {
  const balancers = [];
  const disabled = [];
  const nodes = (config.nodes || []).filter(isXrayNode);
  const tags = outbounds.map(({ tag }) => tag).filter(Boolean).sort();
  const prefixTags = new Set(tags.filter((tag, index) => tags[index + 1]?.startsWith(tag)));
  const used = new Set(tags);
  const manualSelectors = (config.balancers || []).flatMap((b) => lines(b.selector));
  const outboundsByTag = new Map(outbounds.map((node) => [node.tag, node]));
  const aliases = new Map();
  let aliasIndex = 0;
  const aliasConflicts = (alias) => tags.some((tag) => tag.startsWith(alias) || alias.startsWith(tag)) ||
    manualSelectors.some((prefix) => alias.startsWith(prefix));
  function exactSelector(tag) {
    if (!prefixTags.has(tag)) return tag;
    if (aliases.has(tag)) return aliases.get(tag);
    // Xray expands every selector as a prefix. Give ambiguous tags their own outbound.
    let alias;
    do {
      alias = "SubGraft-" + ++aliasIndex + ":";
      if (aliasConflicts(alias)) {
        alias = String.fromCodePoint(0xf0000 + aliasIndex) + alias;
      }
    } while (used.has(alias) || aliasConflicts(alias));
    used.add(alias);
    aliases.set(tag, alias);
    outbounds.push({ ...outboundsByTag.get(tag), tag: alias });
    return alias;
  }

  for (const [idx, b] of (rawConfig?.balancers || config.balancers || []).entries()) {
    if (rawConfig && !isEntryEnabled(rawConfig, "balancers", b, idx)) {
      if (comments) disabled.push({ idx: balancers.length, block: JSON.stringify(buildXrayBalancer(b), null, 2) });
      continue;
    }
    if (!String(b.tag || "").trim()) continue;
    const selector = lines(b.selector);
    const includesSources = groupIncludedSubscriptions(b).length > 0;
    const matches = matchGroupNodes(b, nodes, (node) => node.tag, locale);
    if (mode === "full" && includesSources && !matches.length && !selector.length && !String(b.fallbackTag || "").trim()) {
      throw sectionError(
        "groups",
        tx(
          "负载均衡器 " + b.tag + " 没有匹配的出站",
          "Balancer \"" + b.tag + "\" has no matching outbounds",
          locale,
        ),
      );
    }
    for (const tag of matches) {
      if (!selector.some((prefix) => tag.startsWith(prefix))) selector.push(exactSelector(tag));
    }
    if (selector.length || includesSources) balancers.push(buildXrayBalancer(b, selector));
  }
  return { balancers, disabled, aliases };
}

function buildXrayDnsServer(s) {
  const address = String(s.address || "").trim();
  if (!address) return null;
  const port = optInt(s.port);
  const timeoutMs = optInt(s.timeoutMs);
  const domains = lines(s.domains);
  const expectIPs = lines(s.expectIPs);
  const unexpectedIPs = lines(s.unexpectedIPs);
  const simple =
    port === undefined &&
    timeoutMs === undefined &&
    !s.queryStrategy &&
    !domains.length &&
    !expectIPs.length &&
    !unexpectedIPs.length &&
    !s.skipFallback &&
    !s.finalQuery;
  if (simple) return address;
  return {
    address,
    ...(port !== undefined ? { port } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    ...(s.queryStrategy ? { queryStrategy: s.queryStrategy } : {}),
    ...(domains.length ? { domains } : {}),
    ...(expectIPs.length ? { expectIPs } : {}),
    ...(unexpectedIPs.length ? { unexpectedIPs } : {}),
    ...(s.skipFallback ? { skipFallback: true } : {}),
    ...(s.finalQuery ? { finalQuery: true } : {}),
  };
}

function buildXrayExtraInbound(item, sniffing, locale = getLocale()) {
  if (item.type === "custom") {
    return parseJsonc(String(item.values || "").trim(), locale);
  }
  const tag = String(item.tag || item.type + "-in").trim();
  if (item.type === "socks") {
    const accounts =
      item.auth === "password" && item.username
        ? [{ user: item.username, pass: item.password || "" }]
        : undefined;
    return {
      tag,
      listen: item.listen || "127.0.0.1",
      port: optInt(item.port) ?? 10818,
      protocol: "socks",
      settings: {
        auth: item.auth === "password" ? "password" : "noauth",
        ...(accounts ? { accounts } : {}),
        udp: item.udp !== false,
      },
      ...(sniffing ? { sniffing } : {}),
    };
  }
  if (item.type === "http") {
    const httpSettings = {};
    if (item.username)
      httpSettings.accounts = [{ user: item.username, pass: item.password || "" }];
    if (item.allowTransparent) httpSettings.allowTransparent = true;
    return {
      tag,
      listen: item.listen || "127.0.0.1",
      port: optInt(item.port) ?? 10819,
      protocol: "http",
      ...(Object.keys(httpSettings).length ? { settings: httpSettings } : {}),
      ...(sniffing ? { sniffing } : {}),
    };
  }
  if (item.type === "tunnel") {
    return {
      tag,
      listen: item.listen || "127.0.0.1",
      port: optInt(item.port) ?? 1054,
      protocol: "tunnel",
      settings: {
        ...(item.address ? { address: item.address } : {}),
        ...(optInt(item.targetPort) !== undefined
          ? { port: optInt(item.targetPort) }
          : {}),
        network: item.network || "tcp,udp",
        ...(item.followRedirect ? { followRedirect: true } : {}),
      },
    };
  }
  return null;
}

function buildXrayRuleItems(r, { customRules, resolveTarget, locale = getLocale() }) {
  if (r.type === "custom" && customRules) {
    return customRules(r, "xray", locale);
  }
  const vals = lines(r.values);
  if (!vals.length) return [];
  const rule = { type: "field" };
  if (r.type === "domain_suffix") {
    rule.domain = vals.map((v) =>
      /^(?:domain|full|regexp|geosite|ext):/.test(v) ? v : "domain:" + v,
    );
  } else if (r.type === "domain") {
    rule.domain = vals.map((v) =>
      /^(?:domain|full|regexp|geosite|ext):/.test(v) ? v : "full:" + v,
    );
  } else if (r.type === "domain_keyword") {
    rule.domain = vals;
  } else if (r.type === "domain_regex") {
    rule.domain = vals.map((v) => (v.startsWith("regexp:") ? v : "regexp:" + v));
  } else if (r.type === "geosite") {
    rule.domain = vals.map((v) => (v.startsWith("geosite:") ? v : "geosite:" + v));
  } else if (r.type === "geoip") {
    rule.ip = vals.map((v) => (v.startsWith("geoip:") ? v : "geoip:" + v));
  } else if (r.type === "ip_cidr") {
    rule.ip = vals;
  } else if (r.type === "port") {
    rule.port = vals.join(",");
  } else if (r.type === "network") {
    rule.network = vals.join(",");
  } else if (r.type === "protocol") {
    rule.protocol = vals;
  } else if (r.type === "inbound_tag") {
    rule.inboundTag = vals;
  } else return [];
  Object.assign(rule, resolveTarget(r.policy));
  return [rule];
}

export function xrayConfig(
  config,
  { customRules, rawConfig = null, comments = null, mode = "template", locale = getLocale() } = {},
) {
  const g = config.general || {};
  const d = config.dns || {};
  const i = config.inbound || {};
  const o = config.outbound || {};
  const p = config.panel || {};
  const routing = config.routing || {};

  const rawNodes = Array.isArray(config.nodes) ? config.nodes : [];
  const nodes = rawNodes.map((node) => {
    const { _native, _subId, _subIds, ...item } = structuredClone(node);
    if (o.muxEnabled && !item.mux && !XRAY_NON_PROXY_PROTOCOLS.has(item.protocol)) {
      item.mux = {
        enabled: true,
        concurrency: optInt(o.muxConcurrency) ?? 8,
        ...(optInt(o.xudpConcurrency) !== undefined ? { xudpConcurrency: optInt(o.xudpConcurrency) } : {}),
        ...(o.xudpProxyUDP443 ? { xudpProxyUDP443: o.xudpProxyUDP443 } : {}),
      };
    }
    return item;
  });

  const directSettings = {};
  if (o.directDomainStrategy && o.directDomainStrategy !== "AsIs") {
    directSettings.domainStrategy = o.directDomainStrategy;
  }
  if (o.fragmentEnabled) {
    directSettings.fragment = {
      packets: o.fragmentPackets || "tlshello",
      length: o.fragmentLength || "100-200",
      interval: o.fragmentInterval || "10-20",
    };
  }
  const direct = {
    protocol: "freedom",
    tag: "DIRECT",
    ...(Object.keys(directSettings).length ? { settings: directSettings } : {}),
  };
  const reject = {
    protocol: "blackhole",
    tag: "REJECT",
    ...(o.rejectResponse === "http" ? { settings: { response: { type: "http" } } } : {}),
  };
  const outbounds = [...nodes, direct, reject];

  const needDnsOut = Boolean(i.dnsInbound) || (config.rules || []).some((r) => r.enabled && r.policy === "dns-out");
  if (needDnsOut) outbounds.push({ tag: "dns-out", protocol: "dns" });
  const { balancers, disabled: disabledBalancerBlocks, aliases } = buildXrayBalancers(
    config, rawConfig, outbounds, { mode, comments, locale },
  );
  const balancerTags = new Set(balancers.map((b) => b.tag));

  // Log
  const log = {
    loglevel: config.logLevel === "warn" ? "warning" : config.logLevel || "warning",
    ...(g.logAccess ? { access: g.logAccess } : {}),
    ...(g.logError ? { error: g.logError } : {}),
    ...(g.dnsLog ? { dnsLog: true } : {}),
    ...(g.maskAddress ? { maskAddress: g.maskAddress } : {}),
  };

  // DNS & FakeDNS
  const dnsServers = [];
  for (const [idx, s] of (rawConfig ? rawConfig.dns?.servers || [] : d.servers || []).entries()) {
    const active = rawConfig
      ? isEntryEnabled(rawConfig, "dns.servers", s, idx)
      : true;
    const built = buildXrayDnsServer(s);
    if (built === null) continue;
    if (active) {
      dnsServers.push(built);
    } else if (comments) {
      addArrayComment(
        comments,
        "dns.servers",
        dnsServers.length,
        JSON.stringify(built, null, 2),
      );
    }
  }
  const fakeDns = Boolean(d.fakeDnsEnabled);
  if (fakeDns && !dnsServers.some((s) => s === "fakedns" || s?.address === "fakedns")) {
    dnsServers.unshift("fakedns");
    shiftArrayComments(comments, "dns.servers", 1);
  }
  const hosts = parseHostsMap(d.hosts);
  const dns = {
    ...(hosts ? { hosts } : {}),
    servers: dnsServers.length ? dnsServers : ["1.1.1.1", "localhost"],
    queryStrategy: d.queryStrategy || "UseIP",
    ...(d.tag ? { tag: d.tag } : {}),
    ...(d.clientIp ? { clientIp: d.clientIp } : {}),
    ...(d.disableCache ? { disableCache: true } : {}),
    ...(d.disableFallback ? { disableFallback: true } : {}),
    ...(d.disableFallbackIfMatch ? { disableFallbackIfMatch: true } : {}),
    ...(d.useSystemHosts ? { useSystemHosts: true } : {}),
    ...(d.enableParallelQuery ? { enableParallelQuery: true } : {}),
    ...(d.serveStale
      ? {
          serveStale: true,
          ...(optInt(d.serveExpiredTTL) !== undefined ? { serveExpiredTTL: optInt(d.serveExpiredTTL) } : {}),
        }
      : {}),
  };

  let fakedns;
  if (fakeDns) {
    fakedns = [];
    if (d.fakeDnsPool4 || !d.fakeDnsPool6) {
      fakedns.push({
        ipPool: d.fakeDnsPool4 || "198.18.0.0/15",
        poolSize: optInt(d.fakeDnsSize4) ?? 65535,
      });
    }
    if (d.fakeDnsPool6) {
      fakedns.push({
        ipPool: d.fakeDnsPool6,
        poolSize: optInt(d.fakeDnsSize6) ?? 65535,
      });
    }
  }

  // Sniffing
  const sniffDest = lines(i.sniffDestOverride || (fakeDns ? "fakedns+others" : "http,tls,quic"));
  const sniffExcluded = lines(i.sniffDomainsExcluded);
  const sniffing = i.sniffEnabled
    ? {
        enabled: true,
        destOverride: sniffDest.length ? sniffDest : ["http", "tls", "quic"],
        ...(i.sniffRouteOnly ? { routeOnly: true } : {}),
        ...(i.sniffMetadataOnly ? { metadataOnly: true } : {}),
        ...(sniffExcluded.length ? { domainsExcluded: sniffExcluded } : {}),
      }
    : null;

  // Inbounds
  const inbounds = [];
  if (i.socks) {
    const accounts =
      i.socksAuth === "password" && i.socksUsername
        ? [{ user: i.socksUsername, pass: i.socksPassword || "" }]
        : undefined;
    inbounds.push({
      tag: String(i.socksTag || "socks-in").trim(),
      listen: i.socksListen || "127.0.0.1",
      port: optInt(i.socksPort) ?? 10808,
      protocol: "socks",
      settings: {
        auth: i.socksAuth === "password" ? "password" : "noauth",
        ...(accounts ? { accounts } : {}),
        udp: i.socksUdp !== false,
      },
      ...(sniffing ? { sniffing } : {}),
    });
  }
  if (i.http) {
    const httpSettings = {};
    if (i.httpUsername) {
      httpSettings.accounts = [{ user: i.httpUsername, pass: i.httpPassword || "" }];
    }
    if (i.httpAllowTransparent) httpSettings.allowTransparent = true;
    inbounds.push({
      tag: String(i.httpTag || "http-in").trim(),
      listen: i.httpListen || "127.0.0.1",
      port: optInt(i.httpPort) ?? 10809,
      protocol: "http",
      ...(Object.keys(httpSettings).length ? { settings: httpSettings } : {}),
      ...(sniffing ? { sniffing } : {}),
    });
  }
  if (i.tun) {
    const gateway = lines(i.tunGateway);
    const tunDns = lines(i.tunDns);
    inbounds.push({
      tag: String(i.tunTag || "tun-in").trim(),
      protocol: "tun",
      settings: {
        name: i.tunName || "xray0",
        mtu: optInt(i.tunMtu) ?? 1500,
        ...(gateway.length ? { gateway } : {}),
        ...(tunDns.length ? { dns: tunDns } : {}),
        ...(i.tunAutoOutboundsInterface ? { autoOutboundsInterface: i.tunAutoOutboundsInterface } : {}),
        ...(i.tunAutoSystemDns ? { autoSystemDnsToGateway: true } : {}),
      },
      ...(sniffing ? { sniffing } : {}),
    });
  }
  if (i.dnsInbound) {
    inbounds.push({
      tag: String(i.dnsTag || "dns-in").trim(),
      listen: i.dnsListen || "127.0.0.1",
      port: optInt(i.dnsPort) ?? 1053,
      protocol: "tunnel",
      settings: {
        address: i.dnsAddress || "1.1.1.1",
        port: optInt(i.dnsTargetPort) ?? 53,
        network: i.dnsNetwork || "tcp,udp",
      },
    });
  }
  for (const [idx, item] of (rawConfig ? rawConfig.extraInbounds || [] : config.extraInbounds || []).entries()) {
    const active = rawConfig
      ? isEntryEnabled(rawConfig, "extraInbounds", item, idx)
      : true;
    if (active) {
      const built = buildXrayExtraInbound(item, sniffing, locale);
      if (built) inbounds.push(built);
    } else if (comments) {
      let block;
      try {
        const built = buildXrayExtraInbound(item, sniffing, locale);
        block = built ? JSON.stringify(built, null, 2) : "";
      } catch {
        block = String(item?.values || "").trim();
      }
      if (block) addArrayComment(comments, "inbounds", inbounds.length, block);
    }
  }

  // Routing rules
  const firstProxyTag = nodes[0]?.tag || balancers[0]?.tag || "DIRECT";
  const resolveTarget = (policy) => {
    if (balancerTags.has(policy)) return { balancerTag: policy };
    if (policy === "PROXY") {
      return balancerTags.has(firstProxyTag)
        ? { balancerTag: firstProxyTag }
        : { outboundTag: firstProxyTag };
    }
    return { outboundTag: policy };
  };

  const rules = [];
  for (const [idx, r] of (rawConfig ? rawConfig.rules || [] : config.rules || []).entries()) {
    const active = rawConfig
      ? isEntryEnabled(rawConfig, "rules", r, idx)
      : r.enabled !== false;
    if (active) {
      rules.push(...buildXrayRuleItems(r, { customRules, resolveTarget, locale }));
    } else if (comments) {
      let blocks;
      try {
        blocks = buildXrayRuleItems(r, { customRules, resolveTarget, locale }).map(
          (item) => JSON.stringify(item, null, 2),
        );
      } catch {
        const rawVal = String(r?.values || "").trim();
        blocks = rawVal ? [rawVal] : [];
      }
      for (const block of blocks) {
        addArrayComment(comments, "routing.rules", rules.length, block);
      }
    }
  }

  const finalPolicy = config.final || "PROXY";
  if (balancerTags.has(finalPolicy)) {
    rules.push({ type: "field", network: "tcp,udp", balancerTag: finalPolicy });
  } else if (finalPolicy !== "PROXY" && finalPolicy !== outbounds[0]?.tag) {
    rules.push({ type: "field", network: "tcp,udp", outboundTag: finalPolicy });
  }

  if (comments && disabledBalancerBlocks.length) {
    if (balancers.length) {
      for (const { idx, block } of disabledBalancerBlocks) {
        addArrayComment(comments, "routing.balancers", idx, block);
      }
    } else {
      addMapComment(
        comments,
        "routing",
        '"balancers": [\n' +
          disabledBalancerBlocks
            .map(({ block }) =>
              block
                .split(/\r?\n/)
                .map((l) => "  " + l)
                .join("\n"),
            )
            .join(",\n") +
          "\n]",
      );
    }
  }

  const result = {
    log,
    dns,
    ...(fakedns ? { fakedns } : {}),
    inbounds,
    outbounds,
    routing: {
      domainStrategy: routing.domainStrategy || "AsIs",
      rules,
      ...(balancers.length ? { balancers } : {}),
    },
  };

  // Policy & Stats
  const level0 = {};
  const hs = optInt(g.policyHandshake);
  const idle = optInt(g.policyConnIdle);
  const up = optInt(g.policyUplinkOnly);
  const down = optInt(g.policyDownlinkOnly);
  const buf = optInt(g.policyBufferSize);
  if (hs !== undefined && hs !== 4) level0.handshake = hs;
  if (idle !== undefined && idle !== 300) level0.connIdle = idle;
  if (up !== undefined && up !== 2) level0.uplinkOnly = up;
  if (down !== undefined && down !== 5) level0.downlinkOnly = down;
  if (buf !== undefined) level0.bufferSize = buf;

  const sysPolicy = {};
  if (p.statsInboundUplink) sysPolicy.statsInboundUplink = true;
  if (p.statsInboundDownlink) sysPolicy.statsInboundDownlink = true;
  if (p.statsOutboundUplink) sysPolicy.statsOutboundUplink = true;
  if (p.statsOutboundDownlink) sysPolicy.statsOutboundDownlink = true;

  if (Object.keys(level0).length || Object.keys(sysPolicy).length) {
    result.policy = {
      ...(Object.keys(level0).length ? { levels: { 0: level0 } } : {}),
      ...(Object.keys(sysPolicy).length ? { system: sysPolicy } : {}),
    };
  }
  if (p.statsEnabled || Object.keys(sysPolicy).length) {
    result.stats = {};
  }
  if (p.enabled) {
    const services = lines(p.services);
    result.api = {
      tag: p.apiTag || "api",
      ...(p.listen ? { listen: p.listen } : {}),
      services: services.length ? services : ["HandlerService", "LoggerService", "StatsService"],
    };
  }
  if (p.metricsEnabled) {
    result.metrics = {
      tag: p.metricsTag || "metrics",
      ...(p.metricsListen ? { listen: p.metricsListen } : {}),
    };
  }

  // Observatory
  if (g.observatoryEnabled) {
    const subjectSelector = lines(g.observatorySubjectSelector);
    for (const [tag, alias] of aliases) {
      if (subjectSelector.some((prefix) => tag.startsWith(prefix)) && !subjectSelector.some((prefix) => alias.startsWith(prefix))) {
        subjectSelector.push(alias);
      }
    }
    if (g.observatoryMode === "burstObservatory") {
      result.burstObservatory = {
        subjectSelector,
        pingConfig: {
          destination: g.observatoryProbeUrl || "https://www.gstatic.com/generate_204",
          interval: g.observatoryProbeInterval || "1m",
          samplingCount: optInt(g.burstSamplingCount) ?? 3,
          ...(g.burstTimeout ? { timeout: g.burstTimeout } : {}),
        },
      };
    } else {
      result.observatory = {
        subjectSelector,
        probeURL: g.observatoryProbeUrl || "https://www.gstatic.com/generate_204",
        probeInterval: g.observatoryProbeInterval || "1m",
        ...(g.observatoryConcurrency ? { enableConcurrency: true } : {}),
      };
    }
  }

  return result;
}

export function isXrayNode(node) {
  return node && typeof node.tag === "string" && node.tag.trim() &&
    typeof node.protocol === "string" && node.protocol.trim() &&
    !XRAY_NON_PROXY_PROTOCOLS.has(node.protocol);
}

export function parseXrayNodes(text, locale = getLocale()) {
  const config = parseJsonc(text, locale);
  const outbounds = Array.isArray(config) ? config : config?.outbounds ?? (config?.protocol ? [config] : []);
  if (!Array.isArray(outbounds))
    throw Error(tx("Xray outbounds 须为数组", "Xray outbounds must be an array", locale));
  const nodes = outbounds.filter(node => !XRAY_NON_PROXY_PROTOCOLS.has(node?.protocol));
  if (!nodes.length || !nodes.every(isXrayNode))
    throw Error(
      tx(
        "Xray 代理出站须填写 protocol 和唯一的 tag",
        "Xray proxy outbounds must specify protocol and a unique tag",
        locale,
      ),
    );
  if (new Set(nodes.map(node => node.tag)).size !== nodes.length)
    throw Error(tx("Xray 出站标签重复", "Duplicate Xray outbound tags", locale));
  return nodes;
}

const DEFAULT_XRAY_ECH_DOH = "https://dns.alidns.com/dns-query";

function isInlineEchBase64(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 16 || /^(?:true|false)$/i.test(trimmed)) return false;
  const match = /^([A-Za-z0-9+/]+|[A-Za-z0-9_-]+)(={0,2})$/.exec(trimmed);
  if (!match) return false;
  const [, body, pad] = match;
  const rem = (4 - (body.length % 4)) % 4;
  return rem !== 3 && (!pad || pad.length === rem);
}

function resolveXrayEch(node) {
  const opts = node["ech-opts"];
  if (opts && typeof opts === "object") {
    if (!opts.enable) return null;
    const config = String(opts.config || "").trim();
    const qsn = String(opts["query-server-name"] || "").trim();
    const dns = String(opts._dns || opts.dns || "").trim();
    let echConfigList = "";
    if (config) {
      if (isInlineEchBase64(config) || config.includes("://")) echConfigList = config;
      else if (config.includes(".")) echConfigList = `${config}+${dns || DEFAULT_XRAY_ECH_DOH}`;
      else echConfigList = dns || DEFAULT_XRAY_ECH_DOH;
    } else if (dns) {
      echConfigList = qsn ? `${qsn}+${dns}` : dns;
    } else if (qsn) {
      echConfigList = `${qsn}+${DEFAULT_XRAY_ECH_DOH}`;
    } else if (String(node._echConfigList || "").trim()) {
      echConfigList = String(node._echConfigList).trim();
    } else {
      echConfigList = DEFAULT_XRAY_ECH_DOH;
    }
    const forceQuery = String(opts["_force-query"] || opts["force-query"] || "").trim();
    const sockopt = opts._sockopt && typeof opts._sockopt === "object" && !Array.isArray(opts._sockopt)
      ? opts._sockopt
      : null;
    return {
      echConfigList,
      ...(["none", "half", "full"].includes(forceQuery) ? { echForceQuery: forceQuery } : {}),
      ...(sockopt ? { echSockopt: sockopt } : {}),
    };
  }
  const raw = String(node._echConfigList || "").trim();
  if (!raw) return null;
  if (isInlineEchBase64(raw) || raw.includes("://")) return { echConfigList: raw };
  if (raw.includes(".")) return { echConfigList: `${raw}+${DEFAULT_XRAY_ECH_DOH}` };
  return { echConfigList: DEFAULT_XRAY_ECH_DOH };
}

export function clashToXray(nodes, locale = getLocale()) {
  return nodes.map(node => {
    const unsupported = parameter => {
      throw Error(
        tx(
          "节点「" + node.name + "」包含未适配的 Xray 参数 " + parameter + "，请导入原生出站 JSON",
          "Node \"" + node.name + "\" uses unsupported Xray parameter \"" + parameter + "\"; please import native outbound JSON",
          locale,
        ),
      );
    };
    const { name: tag, type, server: address } = node;
    const port = +node.port;
    const endpoint = { address, port };
    if (!Number.isInteger(port) || port < 1 || port > 65535) unsupported("port");
    for (const key of ["plugin", "smux", "dialer-proxy", "udp-over-tcp", "h2-opts", "http-opts", "reality-opts.pqv"])
      if (key === "reality-opts.pqv" ? node["reality-opts"]?.pqv : node[key]) unsupported(key);
    let protocol = type, settings;
    if (type === "vless" || type === "vmess") {
      if (!node.uuid) unsupported("uuid");
      if (type === "vmess" && +node.alterId) unsupported("alterId");
      settings = { vnext: [{ ...endpoint, users: [{
        id: node.uuid,
        ...(type === "vless" ? { encryption: node.encryption || "none", ...(node.flow ? { flow: node.flow } : {}) }
          : { security: node.cipher || "auto" }),
      }] }] };
    } else if (type === "trojan" || type === "ss") {
      if (!node.password) unsupported("password");
      if (type === "ss") {
        if (!/^(?:aes-(?:128|256)-gcm|chacha20-(?:ietf-)?poly1305|xchacha20-ietf-poly1305|2022-blake3-(?:aes-(?:128|256)-gcm|chacha20-poly1305))$/.test(node.cipher || ""))
          unsupported("cipher");
        protocol = "shadowsocks";
      }
      settings = { servers: [{ ...endpoint, password: node.password, ...(type === "ss" ? { method: node.cipher } : {}) }] };
    } else if (type === "socks5" || type === "http") {
      protocol = type === "socks5" ? "socks" : type;
      settings = { servers: [{ ...endpoint, ...(node.username ? { users: [{ user: node.username, pass: node.password || "" }] } : {}) }] };
    } else if (type === "hysteria2") {
      for (const key of ["obfs", "obfs-password", "up", "down", "ports", "hop-interval", "fingerprint"])
        if (node[key]) unsupported(key);
      if (!node.password) unsupported("password");
      protocol = "hysteria";
      settings = { ...endpoint, version: 2 };
    } else unsupported(type);
    const stream = {};
    const reality = node["reality-opts"];
    const ech = resolveXrayEch(node);
    if (reality) {
      if (ech) unsupported("ech-opts");
      if (!reality["public-key"] || !(node.servername || node.sni)) unsupported("reality-opts");
      stream.security = "reality";
      stream.realitySettings = {
        serverName: node.servername || node.sni, password: reality["public-key"],
        shortId: reality["short-id"] || "", fingerprint: node["client-fingerprint"] || "chrome",
      };
    } else if (node.tls || type === "trojan" || type === "hysteria2") {
      stream.security = "tls";
      stream.tlsSettings = {
        serverName: node.servername || node.sni || address,
        ...(node.alpn ? { alpn: Array.isArray(node.alpn) ? node.alpn : [node.alpn] } : {}),
        ...(node["skip-cert-verify"] ? { allowInsecure: true } : {}),
        ...(node["client-fingerprint"] ? { fingerprint: node["client-fingerprint"] } : {}),
        ...(ech || {}),
      };
    } else if (ech) {
      unsupported("ech-opts");
    }
    const network = node.network || "tcp";
    if (type === "hysteria2") {
      if (node.network || reality) unsupported(node.network || "reality-opts");
      stream.network = "hysteria";
      stream.hysteriaSettings = { version: 2, auth: node.password };
    } else if (network === "ws" || network === "httpupgrade") {
      const ws = node["ws-opts"] || {};
      if (network === "httpupgrade" || ws["v2ray-http-upgrade"]) {
        const rawHeaders =
          ws.headers && typeof ws.headers === "object" && !Array.isArray(ws.headers)
            ? ws.headers
            : null;
        const host = rawHeaders?.Host ?? rawHeaders?.host;
        const extraHeaders = rawHeaders
          ? Object.fromEntries(
              Object.entries(rawHeaders).filter(([k]) => k !== "Host" && k !== "host"),
            )
          : null;
        stream.network = "httpupgrade";
        stream.httpupgradeSettings = {
          path: ws.path || "/",
          ...(host ? { host } : {}),
          ...(extraHeaders && Object.keys(extraHeaders).length
            ? { headers: extraHeaders }
            : {}),
        };
      } else {
        if (ws["early-data-header-name"] && ws["early-data-header-name"].toLowerCase() !== "sec-websocket-protocol") unsupported("early-data-header-name");
        const path = ws.path || "/";
        stream.network = "ws";
        stream.wsSettings = { path: ws["max-early-data"] ? path + (path.includes("?") ? "&" : "?") + "ed=" + ws["max-early-data"] : path,
          ...(ws.headers ? { headers: ws.headers } : {}) };
      }
    } else if (network === "grpc") {
      stream.network = "grpc";
      stream.grpcSettings = { serviceName: node["grpc-opts"]?.["grpc-service-name"] || "" };
    } else if (network === "xhttp") {
      stream.network = "xhttp";
      stream.xhttpSettings = node["xhttp-opts"] || {};
    } else if (!["tcp", "raw"].includes(network)) unsupported(network);
    return { tag, protocol, settings, ...(Object.keys(stream).length ? { streamSettings: stream } : {}) };
  });
}
