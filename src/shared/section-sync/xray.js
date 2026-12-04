import { tx } from "../i18n.js";
import { XRAY_EXTRA_INBOUND_TYPES, uid, newXrayExtraInbound } from "../model.js";
import { XRAY_NON_PROXY_PROTOCOLS } from "../xray.js";
import { boolVal, hostsStr, intVal, listStr } from "./helpers.js";

const XRAY_EXTRA_INBOUND_TYPE_SET = new Set(
  XRAY_EXTRA_INBOUND_TYPES.map(([t]) => t),
);

function syncBalancers(parsed, previous, compiled) {
  return (Array.isArray(parsed) ? parsed : []).map((b, idx) => {
    const existing = previous.find(({ tag }) => tag === b.tag);
    const selector = listStr(b.selector);
    const generated = compiled.find(({ tag }) => tag === b.tag);
    const preserveSources = existing && generated && selector === listStr(generated.selector);
    return {
      id: existing?.id || uid(),
      tag: String(b.tag || "balancer-" + (idx + 1)),
      selector: preserveSources ? existing.selector : selector,
      strategy: b.strategy?.type || "random",
      fallbackTag: b.fallbackTag ? String(b.fallbackTag) : "",
      ...(preserveSources && {
        includeSubscriptions: existing.includeSubscriptions,
        includeNodes: existing.includeNodes,
        filter: existing.filter,
        excludeFilter: existing.excludeFilter,
      }),
    };
  });
}

export function syncXray(section, parsed, c, compiledBalancers = []) {
  const g = (c.general ??= {});
  const d = (c.dns ??= {});
  const i = (c.inbound ??= {});
  const o = (c.outbound ??= {});
  const p = (c.panel ??= {});

  if (section === "general") {
    if (parsed.log && typeof parsed.log === "object") {
      if (parsed.log.loglevel) c.logLevel = String(parsed.log.loglevel);
      g.maskAddress = parsed.log.maskAddress ? String(parsed.log.maskAddress) : "";
      g.logAccess = parsed.log.access ? String(parsed.log.access) : "";
      g.logError = parsed.log.error ? String(parsed.log.error) : "";
      g.dnsLog = boolVal(parsed.log.dnsLog, false);
    }
    const lv0 = parsed.policy?.levels?.["0"];
    if (lv0 && typeof lv0 === "object") {
      g.policyHandshake = lv0.handshake !== undefined ? intVal(lv0.handshake, 4) : 4;
      g.policyConnIdle = lv0.connIdle !== undefined ? intVal(lv0.connIdle, 300) : 300;
      g.policyUplinkOnly = lv0.uplinkOnly !== undefined ? intVal(lv0.uplinkOnly, 2) : 2;
      g.policyDownlinkOnly = lv0.downlinkOnly !== undefined ? intVal(lv0.downlinkOnly, 5) : 5;
      g.policyBufferSize = intVal(lv0.bufferSize, "");
    } else {
      g.policyHandshake = 4;
      g.policyConnIdle = 300;
      g.policyUplinkOnly = 2;
      g.policyDownlinkOnly = 5;
      g.policyBufferSize = "";
    }
    if (parsed.burstObservatory && typeof parsed.burstObservatory === "object") {
      g.observatoryEnabled = true;
      g.observatoryMode = "burstObservatory";
      g.observatorySubjectSelector = listStr(parsed.burstObservatory.subjectSelector);
      const pc = parsed.burstObservatory.pingConfig || {};
      if (pc.destination) g.observatoryProbeUrl = String(pc.destination);
      if (pc.interval) g.observatoryProbeInterval = String(pc.interval);
      if (pc.samplingCount !== undefined) {
        g.burstSamplingCount = intVal(pc.samplingCount, 3);
      } else if (pc.sampling !== undefined) {
        g.burstSamplingCount = intVal(pc.sampling, 3);
      }
      if (pc.timeout) g.burstTimeout = String(pc.timeout);
    } else if (parsed.observatory && typeof parsed.observatory === "object") {
      g.observatoryEnabled = true;
      g.observatoryMode = "observatory";
      g.observatorySubjectSelector = listStr(parsed.observatory.subjectSelector);
      const probeUrl =
        parsed.observatory.probeURL ?? parsed.observatory.probeUrl;
      if (probeUrl) g.observatoryProbeUrl = String(probeUrl);
      if (parsed.observatory.probeInterval)
        g.observatoryProbeInterval = String(parsed.observatory.probeInterval);
      g.observatoryConcurrency = boolVal(parsed.observatory.enableConcurrency, false);
    } else {
      g.observatoryEnabled = false;
    }
    return;
  }

  if (section === "dns") {
    const dns = parsed.dns;
    if (dns && typeof dns === "object") {
      d.queryStrategy = dns.queryStrategy ? String(dns.queryStrategy) : "UseIP";
      d.tag = dns.tag ? String(dns.tag) : "";
      d.clientIp = dns.clientIp ? String(dns.clientIp) : "";
      d.useSystemHosts = boolVal(dns.useSystemHosts, false);
      d.disableCache = boolVal(dns.disableCache, false);
      d.disableFallback = boolVal(dns.disableFallback, false);
      d.disableFallbackIfMatch = boolVal(dns.disableFallbackIfMatch, false);
      d.enableParallelQuery = boolVal(dns.enableParallelQuery, false);
      d.serveStale = boolVal(dns.serveStale, false);
      d.serveExpiredTTL = intVal(dns.serveExpiredTTL, "");
      d.hosts = hostsStr(dns.hosts);
      if (Array.isArray(dns.servers)) {
        const prev = d.servers || [];
        d.servers = dns.servers
          .filter(
            (s) =>
              s !== "fakedns" &&
              (typeof s === "string" ||
                (s !== null && typeof s === "object" && !Array.isArray(s))),
          )
          .map((s, idx) => {
            if (typeof s === "string") {
              return {
                id: prev[idx]?.id || uid(),
                address: s,
                port: "",
                domains: "",
                expectIPs: "",
                unexpectedIPs: "",
                timeoutMs: "",
                queryStrategy: "",
                skipFallback: false,
                finalQuery: false,
              };
            }
            return {
              id: prev[idx]?.id || uid(),
              address: String(s.address || ""),
              port: intVal(s.port, ""),
              domains: listStr(s.domains),
              expectIPs: listStr(s.expectIPs),
              unexpectedIPs: listStr(s.unexpectedIPs),
              timeoutMs: intVal(s.timeoutMs, ""),
              queryStrategy: s.queryStrategy ? String(s.queryStrategy) : "",
              skipFallback: boolVal(s.skipFallback, false),
              finalQuery: boolVal(s.finalQuery, false),
            };
          });
      }
    }
    const fd = Array.isArray(parsed.fakedns)
      ? parsed.fakedns.filter((item) => item && typeof item === "object" && item.ipPool)
      : parsed.fakedns && typeof parsed.fakedns === "object" && parsed.fakedns.ipPool
        ? [parsed.fakedns]
        : [];
    if (fd.length) {
      d.fakeDnsEnabled = true;
      const v4 = fd.find((item) => !String(item.ipPool).includes(":"));
      const v6 = fd.find((item) => String(item.ipPool).includes(":"));
      d.fakeDnsPool4 = v4 ? String(v4.ipPool) : "";
      if (v4?.poolSize !== undefined) d.fakeDnsSize4 = intVal(v4.poolSize, 65535);
      d.fakeDnsPool6 = v6 ? String(v6.ipPool) : "";
      if (v6?.poolSize !== undefined) d.fakeDnsSize6 = intVal(v6.poolSize, 65535);
    } else {
      d.fakeDnsEnabled = false;
    }
    return;
  }

  if (section === "inbounds" && Array.isArray(parsed.inbounds)) {
    const used = new Set();
    const extraTags = new Set(
      (c.extraInbounds || []).map((x) => x?.tag).filter(Boolean),
    );
    const pickPrimary = (matchProto, primaryTag, wasEnabled) =>
      parsed.inbounds.find((x) => matchProto(x) && x.tag === primaryTag) ||
      (wasEnabled
        ? parsed.inbounds.find((x) => matchProto(x) && !extraTags.has(x.tag))
        : parsed.inbounds.find(
            (x) => matchProto(x) && !extraTags.has(x.tag) && x.tag === primaryTag,
          ));
    const socks = pickPrimary(
      (x) => x.protocol === "socks",
      i.socksTag || "socks-in",
      Boolean(i.socks),
    );
    const http = pickPrimary(
      (x) => x.protocol === "http",
      i.httpTag || "http-in",
      Boolean(i.http),
    );
    const tun = pickPrimary(
      (x) => x.protocol === "tun",
      i.tunTag || "tun-in",
      Boolean(i.tun),
    );
    const dnsIn = pickPrimary(
      (x) => x.protocol === "tunnel" || x.protocol === "dokodemo-door",
      i.dnsTag || "dns-in",
      Boolean(i.dnsInbound),
    );

    i.socks = Boolean(socks);
    if (socks) {
      used.add(socks);
      i.socksTag = socks.tag || "socks-in";
      i.socksListen = socks.listen || "127.0.0.1";
      i.socksPort = intVal(socks.port, 10808);
      i.socksAuth = socks.settings?.auth || "noauth";
      i.socksUdp = socks.settings?.udp !== false;
      const acc = socks.settings?.accounts?.[0];
      i.socksUsername = acc?.user || "";
      i.socksPassword = acc?.pass || "";
    }
    i.http = Boolean(http);
    if (http) {
      used.add(http);
      i.httpTag = http.tag || "http-in";
      i.httpListen = http.listen || "127.0.0.1";
      i.httpPort = intVal(http.port, 10809);
      i.httpAllowTransparent = boolVal(http.settings?.allowTransparent, false);
      const acc = http.settings?.accounts?.[0];
      i.httpUsername = acc?.user || "";
      i.httpPassword = acc?.pass || "";
    }
    i.tun = Boolean(tun);
    if (tun) {
      used.add(tun);
      i.tunTag = tun.tag || "tun-in";
      i.tunName = tun.settings?.name || "xray0";
      i.tunMtu = intVal(tun.settings?.mtu ?? tun.settings?.MTU, 1500);
      i.tunGateway = listStr(tun.settings?.gateway);
      i.tunDns = listStr(tun.settings?.dns);
      i.tunAutoOutboundsInterface = tun.settings?.autoOutboundsInterface || "";
      i.tunAutoSystemDns = boolVal(tun.settings?.autoSystemDnsToGateway, false);
    }
    i.dnsInbound = Boolean(dnsIn);
    if (dnsIn) {
      used.add(dnsIn);
      i.dnsTag = dnsIn.tag || "dns-in";
      i.dnsListen = dnsIn.listen || "127.0.0.1";
      i.dnsPort = intVal(dnsIn.port, 1053);
      i.dnsAddress = dnsIn.settings?.address || "1.1.1.1";
      i.dnsTargetPort = intVal(dnsIn.settings?.port, 53);
      i.dnsNetwork = dnsIn.settings?.network || "tcp,udp";
    }
    const sniffSrc = socks || http || tun;
    if (sniffSrc?.sniffing) {
      i.sniffEnabled = sniffSrc.sniffing.enabled !== false;
      if (Array.isArray(sniffSrc.sniffing.destOverride))
        i.sniffDestOverride = sniffSrc.sniffing.destOverride.join(",");
      i.sniffDomainsExcluded = listStr(sniffSrc.sniffing.domainsExcluded);
      i.sniffRouteOnly = boolVal(sniffSrc.sniffing.routeOnly, false);
      i.sniffMetadataOnly = boolVal(sniffSrc.sniffing.metadataOnly, false);
    } else if (sniffSrc) {
      i.sniffEnabled = false;
    }

    const extras = parsed.inbounds.filter((x) => !used.has(x));
    const prevExtras = c.extraInbounds || [];
    c.extraInbounds = extras.map((inb, idx) => {
      const existing = prevExtras.find((x) => x.tag === inb.tag);
      const proto = inb.protocol === "dokodemo-door" ? "tunnel" : inb.protocol;
      if (!XRAY_EXTRA_INBOUND_TYPE_SET.has(proto)) {
        return {
          ...newXrayExtraInbound("custom", idx + 1),
          id: existing?.id || uid(),
          name: inb.tag || inb.protocol || tx("自定义入站", "Custom Inbound"),
          values: JSON.stringify(inb, null, 2),
        };
      }
      const acc = inb.settings?.accounts?.[0];
      return {
        ...newXrayExtraInbound(proto, idx + 1),
        id: existing?.id || uid(),
        tag: inb.tag || `${proto}-${idx + 1}`,
        listen: inb.listen || "127.0.0.1",
        port: intVal(inb.port, 10810),
        auth: inb.settings?.auth || "noauth",
        username: acc?.user || "",
        password: acc?.pass || "",
        udp: inb.settings?.udp !== false,
        allowTransparent: boolVal(inb.settings?.allowTransparent, false),
        address: inb.settings?.address || "",
        targetPort: intVal(inb.settings?.port, 53),
        network: inb.settings?.network || "tcp,udp",
        followRedirect: boolVal(inb.settings?.followRedirect, false),
      };
    });
    return;
  }

  if (section === "panel") {
    p.enabled = Boolean(parsed.api);
    if (parsed.api) {
      if (parsed.api.tag) p.apiTag = String(parsed.api.tag);
      p.listen = parsed.api.listen ? String(parsed.api.listen) : "";
      if (parsed.api.services) p.services = listStr(parsed.api.services);
    }
    p.statsEnabled = Boolean(parsed.stats);
    const sys = parsed.policy?.system || {};
    p.statsInboundUplink = boolVal(sys.statsInboundUplink, false);
    p.statsInboundDownlink = boolVal(sys.statsInboundDownlink, false);
    p.statsOutboundUplink = boolVal(sys.statsOutboundUplink, false);
    p.statsOutboundDownlink = boolVal(sys.statsOutboundDownlink, false);
    p.metricsEnabled = Boolean(parsed.metrics);
    if (parsed.metrics) {
      if (parsed.metrics.tag) p.metricsTag = String(parsed.metrics.tag);
      p.metricsListen = parsed.metrics.listen ? String(parsed.metrics.listen) : "";
    }
    return;
  }

  if (section === "groups") {
    if (Array.isArray(parsed.outbounds)) {
      const direct = parsed.outbounds.find((x) => x.tag === "DIRECT" || x.protocol === "freedom");
      if (direct) {
        o.directDomainStrategy = direct.settings?.domainStrategy || "AsIs";
        const frag = direct.settings?.fragment;
        o.fragmentEnabled = Boolean(frag);
        if (frag) {
          o.fragmentPackets = frag.packets || "tlshello";
          o.fragmentLength = frag.length || "100-200";
          o.fragmentInterval = frag.interval || "10-20";
        }
      }
      const reject = parsed.outbounds.find((x) => x.tag === "REJECT" || x.protocol === "blackhole");
      if (reject) {
        o.rejectResponse = reject.settings?.response?.type || "none";
      }
      const proxyNodes = parsed.outbounds.filter(
        (x) => !XRAY_NON_PROXY_PROTOCOLS.has(x.protocol),
      );
      if (proxyNodes.length) {
        const muxNode = proxyNodes.find((n) => n.mux?.enabled);
        o.muxEnabled = Boolean(muxNode);
        if (muxNode?.mux) {
          if (muxNode.mux.concurrency !== undefined) o.muxConcurrency = intVal(muxNode.mux.concurrency, 8);
          if (muxNode.mux.xudpConcurrency !== undefined)
            o.xudpConcurrency = intVal(muxNode.mux.xudpConcurrency, 16);
          if (muxNode.mux.xudpProxyUDP443) o.xudpProxyUDP443 = String(muxNode.mux.xudpProxyUDP443);
        }
      }
    }
    if (parsed.routing && typeof parsed.routing === "object") {
      c.balancers = syncBalancers(parsed.routing.balancers, c.balancers || [], compiledBalancers);
    } else {
      c.balancers = [];
    }
    return;
  }

  if (section === "rules" && parsed.routing && typeof parsed.routing === "object") {
    c.routing ??= {};
    if (parsed.routing.domainStrategy) c.routing.domainStrategy = String(parsed.routing.domainStrategy);
  }
}

