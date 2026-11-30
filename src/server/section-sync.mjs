import {
  SINGBOX_OUTBOUND_TYPES,
  SUBSCRIPTION_ALL_ID,
  uid,
  newSingboxInbound,
  newMihomoListener,
  newXrayExtraInbound,
  newRule,
} from "../shared/model.js";
import { isObjectConfig } from "../shared/config-schema.js";
import {
  compile,
  extractConfigSection,
  parseConfigSection,
  parseIni,
} from "./compiler.mjs";
import {
  DIALER_JSON_KEYS,
  extractSingboxDialerFields,
  groupIncludedSubscriptions,
  parseDurationSeconds,
} from "./compiler/shared.mjs";

const listStr = (v, sep = "\n") =>
  Array.isArray(v) ? v.map((x) => String(x)).join(sep) : v == null ? "" : String(v);

const csvStr = (v) =>
  Array.isArray(v) ? v.map((x) => String(x)).join(", ") : v == null ? "" : String(v);

const hostsStr = (obj) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
  return Object.entries(obj)
    .map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(", ") : v}`)
    .join("\n");
};

const boolVal = (v, fallback = false) => {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const lower = v.trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
  }
  return fallback;
};

const intVal = (v, fallback = "") => {
  if (v === "" || v === null || v === undefined) return fallback;
  const n = Number(String(v).replace(/s$/i, ""));
  return Number.isFinite(n) && Number.isInteger(n) ? n : fallback;
};

const tagAlias = (tag) =>
  tag === "🟢 DIRECT" ? "DIRECT" : tag === "🔴 REJECT" ? "REJECT" : tag;

function iniKV(linesArr = []) {
  const map = new Map();
  for (const raw of linesArr) {
    const line = String(raw || "").trim();
    if (!line || /^[#;]/.test(line)) continue;
    const eq = line.indexOf("=");
    if (eq < 0) {
      map.set(line.toLowerCase(), true);
      continue;
    }
    const key = line.slice(0, eq).trim().toLowerCase();
    const val = line.slice(eq + 1).trim();
    map.set(key, val);
  }
  return map;
}

function iniSectionLookup(parsed, ...names) {
  for (const [k, v] of Object.entries(parsed || {})) {
    if (names.some((n) => n.toLowerCase() === k.toLowerCase())) return v;
  }
  return null;
}

function canonicalEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => canonicalEqual(item, b[i]));
  }
  const ka = Object.keys(a).filter((k) => a[k] !== undefined).sort();
  const kb = Object.keys(b).filter((k) => b[k] !== undefined).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => k === kb[i] && canonicalEqual(a[k], b[k]));
}

function syncMihomo(section, parsed, c) {
  const g = (c.general ??= {});
  const d = (c.dns ??= {});
  const i = (c.inbound ??= {});
  const p = (c.panel ??= {});

  if (section === "general") {
    if ("mode" in parsed) g.mode = String(parsed.mode || "rule");
    if ("log-level" in parsed) c.logLevel = String(parsed["log-level"] || "info");
    if ("ipv6" in parsed) c.ipv6 = boolVal(parsed.ipv6, c.ipv6);
    g.findProcessMode = parsed["find-process-mode"] ? String(parsed["find-process-mode"]) : "strict";
    g.unifiedDelay = boolVal(parsed["unified-delay"], false);
    g.tcpConcurrent = boolVal(parsed["tcp-concurrent"], false);
    g.globalClientFingerprint = parsed["global-client-fingerprint"]
      ? String(parsed["global-client-fingerprint"])
      : "";
    g.globalUa = parsed["global-ua"] ? String(parsed["global-ua"]) : "";
    g.interfaceName = parsed["interface-name"] ? String(parsed["interface-name"]) : "";
    g.routingMark = intVal(parsed["routing-mark"], "");
    g.disableKeepAlive = boolVal(parsed["disable-keep-alive"], false);
    g.keepAliveIdle = intVal(parsed["keep-alive-idle"], "");
    g.keepAliveInterval = intVal(parsed["keep-alive-interval"], "");

    const prof = parsed.profile || {};
    g.storeSelected = prof["store-selected"] !== false;
    g.storeFakeIp = prof["store-fake-ip"] !== false;
    g.etagSupport = parsed["etag-support"] !== false;

    const sn = parsed.sniffer;
    g.snifferEnable = Boolean(sn?.enable);
    if (sn && typeof sn === "object") {
      g.snifferParsePureIp = sn["parse-pure-ip"] !== false;
      g.snifferForceDnsMapping = sn["force-dns-mapping"] !== false;
      g.snifferOverrideDestination = boolVal(sn["override-destination"], false);
      g.snifferHttpPorts = csvStr(sn.sniff?.HTTP?.ports);
      g.snifferTlsPorts = csvStr(sn.sniff?.TLS?.ports);
      g.snifferQuicPorts = csvStr(sn.sniff?.QUIC?.ports);
      g.snifferForceDomain = listStr(sn["force-domain"]);
      g.snifferSkipDomain = listStr(sn["skip-domain"]);
    }

    g.geodataMode = boolVal(parsed["geodata-mode"], false);
    g.geodataLoader = parsed["geodata-loader"] ? String(parsed["geodata-loader"]) : "standard";
    g.geositeMatcher = parsed["geosite-matcher"] ? String(parsed["geosite-matcher"]) : "succinct";
    g.geoAutoUpdate = boolVal(parsed["geo-auto-update"], false);
    if (parsed["geo-update-interval"] !== undefined) {
      g.geoUpdateInterval = intVal(parsed["geo-update-interval"], 24);
    }
    const geox = parsed["geox-url"] || {};
    g.geoxGeoip = geox.geoip ? String(geox.geoip) : "";
    g.geoxGeosite = geox.geosite ? String(geox.geosite) : "";
    g.geoxMmdb = geox.mmdb ? String(geox.mmdb) : "";
    g.geoxAsn = geox.asn ? String(geox.asn) : "";

    const ntp = parsed.ntp;
    g.ntpEnable = Boolean(ntp?.enable);
    if (ntp && typeof ntp === "object") {
      if (ntp.server !== undefined) g.ntpServer = String(ntp.server);
      if (ntp.port !== undefined) g.ntpPort = intVal(ntp.port, 123);
      if (ntp.interval !== undefined) g.ntpInterval = intVal(ntp.interval, 30);
      g.ntpDialerProxy = ntp["dialer-proxy"] ? String(ntp["dialer-proxy"]) : "";
      g.ntpWriteToSystem = boolVal(ntp["write-to-system"], false);
    }
    return;
  }

  if (section === "dns") {
    const dns = parsed.dns;
    if (dns && typeof dns === "object") {
      if ("enable" in dns) d.enabled = boolVal(dns.enable, true);
      if ("listen" in dns) d.listen = String(dns.listen || "");
      if ("ipv6" in dns) d.ipv6 = boolVal(dns.ipv6, c.ipv6);
      if ("enhanced-mode" in dns) d.mode = String(dns["enhanced-mode"] || "fake-ip");
      d.cacheAlgorithm = dns["cache-algorithm"] ? String(dns["cache-algorithm"]) : "lru";
      d.respectRules = boolVal(dns["respect-rules"], false);
      d.preferH3 = boolVal(dns["prefer-h3"], false);
      d.useHosts = dns["use-hosts"] !== false;
      d.useSystemHosts = dns["use-system-hosts"] !== false;
      d.directNameserverFollowPolicy = boolVal(dns["direct-nameserver-follow-policy"], false);
      if ("fake-ip-range" in dns) d.fakeip = String(dns["fake-ip-range"] || "");
      d.fakeip6 = dns["fake-ip-range6"] ? String(dns["fake-ip-range6"]) : "";
      d.fakeIpTtl = intVal(dns["fake-ip-ttl"], "");
      d.fakeFilterMode = dns["fake-ip-filter-mode"] ? String(dns["fake-ip-filter-mode"]) : "blacklist";
      if ("fake-ip-filter" in dns) d.fakeFilter = listStr(dns["fake-ip-filter"]);
      if ("nameserver" in dns) d.nameservers = listStr(dns.nameserver);
      if ("default-nameserver" in dns) d.defaultNameservers = listStr(dns["default-nameserver"]);
      if ("proxy-server-nameserver" in dns) d.proxyNameservers = listStr(dns["proxy-server-nameserver"]);
      d.directNameservers = listStr(dns["direct-nameserver"]);
      d.fallback = listStr(dns.fallback);
      const ff = dns["fallback-filter"];
      if (ff && typeof ff === "object") {
        d.fallbackGeoip = ff.geoip !== false;
        d.fallbackGeoipCode = ff["geoip-code"] ? String(ff["geoip-code"]) : "CN";
        d.fallbackGeosite = listStr(ff.geosite);
        d.fallbackIpcidr = listStr(ff.ipcidr);
        d.fallbackDomain = listStr(ff.domain);
      } else {
        d.fallbackGeoip = true;
        d.fallbackGeoipCode = "CN";
        d.fallbackGeosite = "";
        d.fallbackIpcidr = "";
        d.fallbackDomain = "";
      }
      if (dns["nameserver-policy"] && typeof dns["nameserver-policy"] === "object") {
        const existing = d.policies || [];
        d.policies = Object.entries(dns["nameserver-policy"]).map(([dom, srv], idx) => ({
          id: existing[idx]?.id || uid(),
          domains: dom,
          servers: listStr(srv),
        }));
      } else {
        d.policies = [];
      }
    }
    if ("hosts" in parsed) d.hosts = hostsStr(parsed.hosts);
    else d.hosts = "";
    return;
  }

  if (section === "inbounds") {
    if ("bind-address" in parsed) i.listen = String(parsed["bind-address"] || "*");
    if ("mixed-port" in parsed) {
      i.mixed = true;
      i.port = intVal(parsed["mixed-port"], i.port);
    } else {
      i.mixed = false;
    }
    if ("allow-lan" in parsed) i.allowLan = boolVal(parsed["allow-lan"], false);
    i.httpPort = intVal(parsed.port, "");
    i.socksPort = intVal(parsed["socks-port"], "");
    i.redirPort = intVal(parsed["redir-port"], "");
    i.tproxyPort = intVal(parsed["tproxy-port"], "");
    i.lanAllowedIps = listStr(parsed["lan-allowed-ips"]);
    i.lanDisallowedIps = listStr(parsed["lan-disallowed-ips"]);
    i.skipAuthPrefixes = listStr(parsed["skip-auth-prefixes"]);
    i.inboundTfo = boolVal(parsed["inbound-tfo"], false);
    i.inboundMptcp = boolVal(parsed["inbound-mptcp"], false);
    if (Array.isArray(parsed.authentication) && parsed.authentication[0]) {
      const pair = String(parsed.authentication[0]);
      const sep = pair.indexOf(":");
      if (sep >= 0) {
        i.username = pair.slice(0, sep);
        i.password = pair.slice(sep + 1);
      }
    } else if (!("authentication" in parsed)) {
      i.username = "";
      i.password = "";
    }
    const tun = parsed.tun;
    i.tun = Boolean(tun?.enable);
    if (tun && typeof tun === "object") {
      i.device = tun.device ? String(tun.device) : "";
      if (tun.mtu !== undefined) i.mtu = intVal(tun.mtu, 1500);
      if (tun.stack !== undefined) i.stack = String(tun.stack);
      i.autoRoute = tun["auto-route"] !== false;
      i.strictRoute = boolVal(tun["strict-route"], false);
      i.autoDetectInterface = tun["auto-detect-interface"] !== false;
      i.autoRedirect = boolVal(tun["auto-redirect"], false);
      i.endpointIndependentNat = boolVal(tun["endpoint-independent-nat"], false);
      i.gso = boolVal(tun.gso, false);
      i.inet4Address = listStr(tun["inet4-address"]);
      i.inet6Address = listStr(tun["inet6-address"]);
      i.dnsHijack = listStr(tun["dns-hijack"]);
      i.routeAddress = listStr(tun["route-address"]);
      i.routeExclude = listStr(tun["route-exclude-address"]);
      i.udpTimeout = intVal(tun["udp-timeout"], "");
    }
    if (Array.isArray(parsed.listeners)) {
      const supported = ["mixed", "socks", "http", "redir", "tproxy", "tunnel"];
      const prev = c.listeners || [];
      c.listeners = parsed.listeners.map((item, idx) => {
        const match = prev.find((x) => x.name && x.name === item.name);
        if (!item || typeof item !== "object" || !supported.includes(item.type)) {
          return {
            ...newMihomoListener("custom", idx + 1),
            id: match?.id || uid(),
            name: item?.name || "自定义监听",
            values: JSON.stringify(item, null, 2),
          };
        }
        const auth = Array.isArray(item.users) && item.users[0] ? item.users[0] : null;
        return {
          ...newMihomoListener(item.type, idx + 1),
          id: match?.id || uid(),
          enabled: true,
          name: String(item.name || item.type + "-" + (idx + 1)),
          listen: String(item.listen || "0.0.0.0"),
          port: intVal(item.port, 7890),
          udp: item.udp !== false,
          proxy: item.proxy ? String(item.proxy) : "",
          target: item.target ? String(item.target) : "",
          network: Array.isArray(item.network)
            ? item.network.join(",")
            : item.network
              ? String(item.network)
              : "tcp,udp",
          username: auth?.username || "",
          password: auth?.password || "",
        };
      });
    } else if (!("listeners" in parsed)) {
      c.listeners = [];
    }
    return;
  }

  if (section === "panel") {
    p.enabled = Boolean(parsed["external-controller"]);
    if (parsed["external-controller"]) p.listen = String(parsed["external-controller"]);
    if ("secret" in parsed) p.secret = String(parsed.secret || "");
    else if (p.enabled) p.secret = "";
    if ("external-ui" in parsed) p.ui = String(parsed["external-ui"] || "");
    p.url = parsed["external-ui-url"] ? String(parsed["external-ui-url"]) : "";
    p.uiName = parsed["external-ui-name"] ? String(parsed["external-ui-name"]) : "";
    p.tlsListen = parsed["external-controller-tls"] ? String(parsed["external-controller-tls"]) : "";
    p.unix = parsed["external-controller-unix"] ? String(parsed["external-controller-unix"]) : "";
    p.dohServer = parsed["external-doh-server"] ? String(parsed["external-doh-server"]) : "";
    const cors = parsed["external-controller-cors"];
    p.corsOrigins = listStr(cors?.["allow-origins"]);
    p.corsPrivateNetwork = boolVal(cors?.["allow-private-network"], false);
    return;
  }

  if (section === "groups" && Array.isArray(parsed["proxy-groups"])) {
    const prev = c.groups || [];
    const nodeSet = new Set((c.nodes || []).map((n) => n.name));
    c.groups = parsed["proxy-groups"].map((grp) => {
      const existing = prev.find((x) => x.name === grp.name);
      const proxies = Array.isArray(grp.proxies) ? grp.proxies.map(String) : [];
      const hasNodes = nodeSet.size > 0 && proxies.some((m) => nodeSet.has(m));
      const members = proxies.filter((m) => !nodeSet.has(m) && m !== "PROXY_NODE");
      const existingSubs = existing ? groupIncludedSubscriptions(existing) : [];
      const includeSubscriptions =
        proxies.includes("PROXY_NODE") || hasNodes
          ? existingSubs.length
            ? existingSubs
            : [SUBSCRIPTION_ALL_ID]
          : proxies.length === 0
            ? existingSubs
            : [];
      return {
        id: existing?.id || uid(),
        name: String(grp.name || ""),
        type: String(grp.type || "select"),
        includeSubscriptions,
        members,
        url: grp.url ? String(grp.url) : existing?.url || "https://www.gstatic.com/generate_204",
        interval: parseDurationSeconds(grp.interval) ?? (existing?.interval || 300),
        tolerance: intVal(grp.tolerance, ""),
        timeout: intVal(grp.timeout, ""),
        strategy: grp.strategy ? String(grp.strategy) : existing?.strategy || "consistent-hashing",
        filter: grp.filter ? String(grp.filter) : "",
        excludeFilter: grp["exclude-filter"] ? String(grp["exclude-filter"]) : "",
        use: listStr(grp.use),
        lazy: grp.lazy !== false,
        hidden: boolVal(grp.hidden, false),
        disableUdp: boolVal(grp["disable-udp"], false),
      };
    });
    return;
  }

  if (section === "rules" && Array.isArray(parsed.rules)) {
    const matchLine = parsed.rules.find((r) => typeof r === "string" && /^MATCH,/i.test(r.trim()));
    if (matchLine) {
      const target = matchLine.split(",")[1]?.trim();
      if (target) c.final = target;
    }
  }
}

function syncSingbox(section, parsed, c) {
  const g = (c.general ??= {});
  const d = (c.dns ??= {});
  const p = (c.panel ??= {});
  const rt = (c.route ??= {});

  if (section === "general") {
    const log = parsed.log;
    if (log && typeof log === "object") {
      g.logDisabled = boolVal(log.disabled, false);
      if (log.level) c.logLevel = String(log.level);
      g.logOutput = log.output ? String(log.output) : "";
      g.logTimestamp = log.timestamp !== false;
    }
    const cf = parsed.experimental?.cache_file;
    if (cf && typeof cf === "object") {
      g.cacheEnabled = cf.enabled !== false;
      g.cachePath = cf.path ? String(cf.path) : "";
      g.cacheId = cf.cache_id ? String(cf.cache_id) : "";
      g.storeDns = boolVal(cf.store_dns, false);
      g.storeFakeIp = boolVal(cf.store_fakeip, false);
      g.cacheBufferSize = cf.buffer_size != null ? String(cf.buffer_size) : "";
      g.cacheFlushInterval = cf.flush_interval ? String(cf.flush_interval) : "";
    } else {
      g.cacheEnabled = false;
    }
    g.certStore = parsed.certificate?.store ? String(parsed.certificate.store) : "";
    const ntp = parsed.ntp;
    g.ntpEnabled = Boolean(ntp?.enabled);
    if (ntp && typeof ntp === "object") {
      if (ntp.server !== undefined) g.ntpServer = String(ntp.server);
      if (ntp.server_port !== undefined) g.ntpPort = intVal(ntp.server_port, 123);
      g.ntpInterval = ntp.interval ? String(ntp.interval) : "";
      g.ntpWriteToSystem = boolVal(ntp.write_to_system, false);
      g.ntpDetour = ntp.detour ? tagAlias(String(ntp.detour)) : "";
      g.ntpDomainResolver = typeof ntp.domain_resolver === "string" ? ntp.domain_resolver : "";
    }
    return;
  }

  if (section === "dns" && parsed.dns && typeof parsed.dns === "object") {
    const dns = parsed.dns;
    if ("final" in dns) d.final = String(dns.final || "");
    d.strategy = dns.strategy ? String(dns.strategy) : "";
    d.timeout = dns.timeout ? String(dns.timeout) : "";
    d.reverse = boolVal(dns.reverse_mapping, false);
    d.cache = !boolVal(dns.disable_cache, false);
    d.disableExpire = boolVal(dns.disable_expire, false);
    d.optimistic = boolVal(dns.optimistic, false);
    d.cacheCapacity = intVal(dns.cache_capacity, "");
    d.clientSubnet = dns.client_subnet ? String(dns.client_subnet) : "";
    if (Array.isArray(dns.servers)) {
      const prev = d.servers || [];
      d.servers = dns.servers.map((s) => {
        const existing = prev.find((x) => x.tag === s.tag);
        return {
          id: existing?.id || uid(),
          tag: String(s.tag || ""),
          type: String(s.type || "udp"),
          server: s.server ? String(s.server) : "",
          port: intVal(s.server_port, s.type === "https" || s.type === "h3" ? 443 : 53),
          path: s.path && s.type !== "hosts" ? String(s.path) : "/dns-query",
          detour: s.detour ? tagAlias(String(s.detour)) : "",
          resolver: typeof s.domain_resolver === "string" ? s.domain_resolver : "",
          inet4: s.inet4_range ? String(s.inet4_range) : "",
          inet6: s.inet6_range ? String(s.inet6_range) : "",
          predefined: s.predefined ? hostsStr(s.predefined) : "",
          hostsPath: s.type === "hosts" && s.path ? String(s.path) : "",
          interfaceName: s.interface ? String(s.interface) : "",
          native: s,
        };
      });
    }
    if (Array.isArray(dns.rules)) {
      const prev = d.rules || [];
      const keys = [
        "domain_suffix",
        "domain",
        "domain_keyword",
        "domain_regex",
        "query_type",
        "rule_set",
        "clash_mode",
        "network",
        "protocol",
      ];
      d.rules = dns.rules.map((r, idx) => {
        const matched = keys.filter((k) => r[k] !== undefined);
        const type = matched.length === 2 && matched.includes("rule_set") && matched.includes("clash_mode")
          ? "rule_set"
          : matched.length === 1 ? matched[0] : "custom";
        if (type === "custom") {
          return {
            id: prev[idx]?.id || uid(),
            type: "custom",
            name: prev[idx]?.name || "",
            values: JSON.stringify(r, null, 2),
            action: r.action || "",
            server: r.server || d.final || "",
          };
        }
        return {
          id: prev[idx]?.id || uid(),
          type,
          values: listStr(r[type]),
          server: r.server || d.final || "",
          action: ["route", "reject", "route-options", "predefined"].includes(r.action)
            ? r.action
            : "",
          rejectMethod: r.method ? String(r.method) : "",
          noDrop: boolVal(r.no_drop, false),
          rcode: r.rcode ? String(r.rcode) : "",
          answer: listStr(r.answer),
          disableCache: boolVal(r.disable_cache, false),
          disableOptimisticCache: boolVal(r.disable_optimistic_cache, false),
          rewriteTtl: intVal(r.rewrite_ttl, ""),
          clientSubnet: r.client_subnet ? String(r.client_subnet) : "",
          nativeRule: r,
        };
      });
    }
    return;
  }

  if (section === "inbounds" && Array.isArray(parsed.inbounds)) {
    const supported = ["mixed", "tun", "socks", "http", "direct", "redirect", "tproxy"];
    const prev = c.inbounds || [];
    c.inbounds = parsed.inbounds.map((inb, idx) => {
      const existing = prev.find((x) => x.tag && x.tag === inb.tag);
      if (!inb || typeof inb !== "object" || !supported.includes(inb.type)) {
        return {
          ...newSingboxInbound("custom", idx + 1),
          id: existing?.id || uid(),
          name: inb?.tag || inb?.type || "自定义入站",
          values: JSON.stringify(inb, null, 2),
        };
      }
      const item = {
        ...newSingboxInbound(inb.type, idx + 1),
        id: existing?.id || uid(),
        tag: String(inb.tag || inb.type + "-in"),
        enabled: true,
        native: inb,
      };
      if (inb.type === "tun") {
        Object.assign(item, {
          device: inb.interface_name ? String(inb.interface_name) : "",
          address: listStr(inb.address),
          mtu: intVal(inb.mtu, 1500),
          autoRoute: inb.auto_route !== false,
          strictRoute: boolVal(inb.strict_route, false),
          autoRedirect: boolVal(inb.auto_redirect, false),
          dnsMode: inb.dns_mode ? String(inb.dns_mode) : "hijack",
          dnsAddress: listStr(inb.dns_address),
          routeExclude: listStr(inb.route_exclude_address),
          routeAddress: listStr(inb.route_address),
          udpTimeout: inb.udp_timeout ? String(inb.udp_timeout) : "",
          udpMapping: boolVal(inb.udp_mapping, false),
        });
      } else {
        const user = Array.isArray(inb.users) && inb.users[0] ? inb.users[0] : null;
        Object.assign(item, {
          listen: String(inb.listen || "127.0.0.1"),
          port: intVal(inb.listen_port, item.port),
          username: user?.username || "",
          password: user?.password || "",
          setSystemProxy: boolVal(inb.set_system_proxy, false),
          tcpFastOpen: boolVal(inb.tcp_fast_open, false),
          tcpMultiPath: boolVal(inb.tcp_multi_path, false),
          udpFragment: boolVal(inb.udp_fragment, false),
          network: inb.network ? String(inb.network) : "",
          overrideAddress: inb.override_address ? String(inb.override_address) : "",
          overridePort: intVal(inb.override_port, ""),
          udpMapping: boolVal(inb.udp_mapping, false),
        });
      }
      return item;
    });
    return;
  }

  if (section === "panel") {
    const clash = parsed.experimental?.clash_api;
    p.enabled = Boolean(clash);
    if (clash && typeof clash === "object") {
      if (clash.external_controller !== undefined) p.listen = String(clash.external_controller);
      p.secret = clash.secret ? String(clash.secret) : "";
      if (clash.external_ui !== undefined) p.ui = String(clash.external_ui);
      p.url = clash.external_ui_download_url ? String(clash.external_ui_download_url) : "";
      p.downloadDetour = clash.external_ui_download_detour
        ? tagAlias(String(clash.external_ui_download_detour))
        : "";
      p.defaultMode = clash.default_mode ? String(clash.default_mode) : "";
      p.corsOrigins = listStr(clash.access_control_allow_origin);
      p.corsPrivateNetwork = boolVal(clash.access_control_allow_private_network, false);
    }
    const v2 = parsed.experimental?.v2ray_api;
    p.v2rayApiEnabled = Boolean(v2);
    if (v2 && typeof v2 === "object") {
      if (v2.listen) p.v2rayListen = String(v2.listen);
      p.v2rayStatsEnabled = v2.stats?.enabled !== false;
    }
    return;
  }

  if (section === "groups" && Array.isArray(parsed.outbounds)) {
    const prev = c.groups || [];
    const nodeTags = new Set((c.nodes || []).map((n) => n.tag || n.name));
    const protocolTypes = new Set(
      SINGBOX_OUTBOUND_TYPES.map(([t]) => t).filter(
        (t) => !["select", "url-test", "direct", "custom"].includes(t),
      ),
    );
    const knownProtocolKeys = new Set([
      "type",
      "tag",
      "server",
      "server_port",
      "username",
      "password",
      "uuid",
      "method",
      "network",
      ...DIALER_JSON_KEYS,
    ]);
    const managedOutbounds = parsed.outbounds.filter(
      (o) =>
        o &&
        typeof o === "object" &&
        !["block", "dns"].includes(o.type) &&
        !nodeTags.has(o.tag),
    );
    if (managedOutbounds.length) {
      c.groups = managedOutbounds.map((o) => {
        const existing = prev.find((x) => x.name === o.tag || x.nativeTag === o.tag);
        if (["selector", "urltest"].includes(o.type)) {
          const membersRaw = (o.outbounds || []).map((t) => tagAlias(String(t)));
          const hasNodes = nodeTags.size > 0 && membersRaw.some((m) => nodeTags.has(m));
          const existingSubs = existing ? groupIncludedSubscriptions(existing) : [];
          const includeSubscriptions =
            membersRaw.includes("PROXY") || hasNodes
              ? existingSubs.length
                ? existingSubs
                : [SUBSCRIPTION_ALL_ID]
              : membersRaw.length === 0
                ? existingSubs
                : [];
          return {
            id: existing?.id || uid(),
            name: String(o.tag || ""),
            type: o.type === "selector" ? "select" : "url-test",
            includeSubscriptions,
            filter: existing?.filter || "",
            excludeFilter: existing?.excludeFilter || "",
            members: membersRaw.filter((m) => m !== "PROXY" && !nodeTags.has(m)),
            url: o.url ? String(o.url) : existing?.url || "https://www.gstatic.com/generate_204",
            interval: parseDurationSeconds(o.interval) ?? (existing?.interval || 300),
            defaultMember: o.default ? tagAlias(String(o.default)) : "",
            tolerance: intVal(o.tolerance, ""),
            idleTimeout: o.idle_timeout ? String(o.idle_timeout) : "",
            interruptExistConnections: boolVal(o.interrupt_exist_connections, false),
            nativeObject: o,
            nativeTag: o.tag,
          };
        }
        if (o.type === "direct") {
          return {
            id: existing?.id || uid(),
            name: String(o.tag || "DIRECT"),
            type: "direct",
            includeSubscriptions: [],
            filter: "",
            excludeFilter: "",
            members: [],
            ...extractSingboxDialerFields(o, tagAlias),
            nativeObject: o,
            nativeTag: o.tag,
          };
        }
        if (protocolTypes.has(o.type)) {
          const rest = Object.fromEntries(
            Object.entries(o).filter(([k]) => !knownProtocolKeys.has(k)),
          );
          return {
            id: existing?.id || uid(),
            name: String(o.tag || ""),
            type: o.type,
            includeSubscriptions: [],
            filter: "",
            excludeFilter: "",
            members: [],
            server: o.server ? String(o.server) : "",
            serverPort: o.server_port ?? "",
            username: o.username ? String(o.username) : "",
            password: o.password ? String(o.password) : "",
            uuid: o.uuid ? String(o.uuid) : "",
            method: o.method ? String(o.method) : "",
            network: o.network ? String(o.network) : "",
            ...extractSingboxDialerFields(o, tagAlias),
            values: Object.keys(rest).length ? JSON.stringify(rest, null, 2) : "",
            nativeObject: o,
            nativeTag: o.tag,
          };
        }
        return {
          id: existing?.id || uid(),
          name: String(o.tag || o.type || "自定义出站"),
          type: "custom",
          includeSubscriptions: [],
          filter: "",
          excludeFilter: "",
          members: [],
          values: JSON.stringify(o, null, 2),
          nativeObject: o,
          nativeTag: o.tag,
        };
      });
    }
    return;
  }

  if (section === "rules" && parsed.route && typeof parsed.route === "object") {
    const route = parsed.route;
    if (route.final) c.final = tagAlias(String(route.final));
    rt.autoDetectInterface = route.auto_detect_interface !== false;
    rt.findProcess = boolVal(route.find_process, false);
    rt.overrideAndroidVpn = boolVal(route.override_android_vpn, false);
    rt.defaultDomainResolver =
      typeof route.default_domain_resolver === "string" ? route.default_domain_resolver : "";
    rt.defaultNetworkStrategy = route.default_network_strategy
      ? String(route.default_network_strategy)
      : "";
    rt.defaultInterface = route.default_interface ? String(route.default_interface) : "";
  }
}

function syncXray(section, parsed, c) {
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
      if (lv0.handshake !== undefined) g.policyHandshake = intVal(lv0.handshake, 4);
      if (lv0.connIdle !== undefined) g.policyConnIdle = intVal(lv0.connIdle, 300);
      if (lv0.uplinkOnly !== undefined) g.policyUplinkOnly = intVal(lv0.uplinkOnly, 2);
      if (lv0.downlinkOnly !== undefined) g.policyDownlinkOnly = intVal(lv0.downlinkOnly, 5);
      g.policyBufferSize = intVal(lv0.bufferSize, "");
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
          .filter((s) => s !== "fakedns")
          .map((s, idx) => {
            if (typeof s === "string") {
              return {
                id: prev[idx]?.id || uid(),
                address: s,
                port: "",
                domains: "",
                expectIPs: "",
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
              queryStrategy: s.queryStrategy ? String(s.queryStrategy) : "",
              skipFallback: boolVal(s.skipFallback, false),
              finalQuery: boolVal(s.finalQuery, false),
            };
          });
      }
    }
    const fd = parsed.fakedns;
    if (Array.isArray(fd) && fd.length) {
      d.fakeDnsEnabled = true;
      if (fd[0]?.ipPool) d.fakeDnsPool4 = String(fd[0].ipPool);
      if (fd[0]?.poolSize !== undefined) d.fakeDnsSize4 = intVal(fd[0].poolSize, 65535);
      d.fakeDnsPool6 = fd[1]?.ipPool ? String(fd[1].ipPool) : "";
      if (fd[1]?.poolSize !== undefined) d.fakeDnsSize6 = intVal(fd[1].poolSize, 65535);
    } else {
      d.fakeDnsEnabled = false;
    }
    return;
  }

  if (section === "inbounds" && Array.isArray(parsed.inbounds)) {
    const used = new Set();
    const socks = parsed.inbounds.find((x) => x.protocol === "socks");
    const http = parsed.inbounds.find((x) => x.protocol === "http");
    const tun = parsed.inbounds.find((x) => x.protocol === "tun");
    const dnsIn = parsed.inbounds.find((x) => x.protocol === "tunnel" || x.protocol === "dokodemo-door");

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
      if (!["socks", "http", "tunnel"].includes(proto)) {
        return {
          ...newXrayExtraInbound("custom", idx + 1),
          id: existing?.id || uid(),
          name: inb.tag || inb.protocol || "自定义入站",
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
      if (parsed.api.listen) p.listen = String(parsed.api.listen);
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
      if (parsed.metrics.listen) p.metricsListen = String(parsed.metrics.listen);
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
        (x) => !["freedom", "blackhole", "dns"].includes(x.protocol),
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
      if (Array.isArray(parsed.routing.balancers)) {
        const prev = c.balancers || [];
        c.balancers = parsed.routing.balancers.map((b, idx) => ({
          id: prev.find((x) => x.tag === b.tag)?.id || uid(),
          tag: String(b.tag || `balancer-${idx + 1}`),
          selector: listStr(b.selector),
          strategy: b.strategy?.type || "random",
          fallbackTag: b.fallbackTag ? String(b.fallbackTag) : "",
        }));
      } else {
        c.balancers = [];
      }
    }
    return;
  }

  if (section === "rules" && parsed.routing && typeof parsed.routing === "object") {
    c.routing ??= {};
    if (parsed.routing.domainStrategy) c.routing.domainStrategy = String(parsed.routing.domainStrategy);
    if (Array.isArray(parsed.routing.balancers)) {
      const prev = c.balancers || [];
      c.balancers = parsed.routing.balancers.map((b, idx) => ({
        id: prev.find((x) => x.tag === b.tag)?.id || uid(),
        tag: String(b.tag || `balancer-${idx + 1}`),
        selector: listStr(b.selector),
        strategy: b.strategy?.type || "random",
        fallbackTag: b.fallbackTag ? String(b.fallbackTag) : "",
      }));
    } else {
      c.balancers = [];
    }
  }
}

function syncIni(client, section, parsed, c) {
  const g = (c.general ??= {});
  const d = (c.dns ??= {});
  const m = (c.mitm ??= {});

  if (section === "general") {
    const kv = iniKV(iniSectionLookup(parsed, "General", "general") || []);
    if (client === "loon") {
      if (kv.has("ip-mode")) d.ipMode = String(kv.get("ip-mode"));
      g.allowUdpProxy = kv.has("allow-udp-proxy") ? boolVal(kv.get("allow-udp-proxy"), true) : true;
      g.allowWifiAccess = boolVal(kv.get("allow-wifi-access"), false);
      if (kv.has("wifi-access-http-port")) g.wifiHttpPort = intVal(kv.get("wifi-access-http-port"), 7222);
      if (kv.has("wifi-access-socket5-port")) g.wifiSocksPort = intVal(kv.get("wifi-access-socket5-port"), 7221);
      g.disableStun = boolVal(kv.get("disable-stun"), false);
      g.enableDnsHijack = boolVal(kv.get("enable-dns-hijack"), false);
      g.proxyTestUrl = kv.get("proxy-test-url") || "";
      g.internetTestUrl = kv.get("internet-test-url") || "";
      g.testTimeout = intVal(kv.get("test-timeout"), 5);
      g.resourceParser = kv.get("resource-parser") || "";
      g.ssidTrigger = kv.get("ssid-trigger") || "";
      g.skipProxy = kv.get("skip-proxy") || "";
      g.bypassTun = kv.get("bypass-tun") || "";
      g.realIp = kv.get("real-ip") || "";
    } else if (client === "quantumultx") {
      g.serverCheckUrl = kv.get("server_check_url") || "";
      g.serverCheckTimeout = intVal(kv.get("server_check_timeout"), "");
      g.networkCheckUrl = kv.get("network_check_url") || "";
      g.geoLocationChecker = kv.get("geo_location_checker") || "";
      g.resourceParserUrl = kv.get("resource_parser_url") || "";
      g.profileImgUrl = kv.get("profile_img_url") || "";
      g.serverCheckUserAgent = kv.get("server_check_user_agent") || "";
      g.dohUserAgent = kv.get("doh_user_agent") || "";
      g.dnsRejectDomainBehavior = kv.get("dns_reject_domain_behavior") || "loopback";
      g.udpPolicyNotSupportedBehavior = kv.get("udp_policy_not_supported_behavior") || "";
      g.fallbackUdpPolicy = kv.get("fallback_udp_policy") || "";
      g.runningModeTrigger = kv.get("running_mode_trigger") || "";
      g.icmpAutoReply = boolVal(kv.get("icmp_auto_reply"), false);
      g.dnsExclusionList = kv.get("dns_exclusion_list") || "";
      g.excludedRoutes = kv.get("excluded_routes") || "";
      g.udpWhitelist = kv.get("udp_whitelist") || "";
      g.udpDropList = kv.get("udp_drop_list") || "";
      g.ssidSuspendedList = kv.get("ssid_suspended_list") || "";
      g.enhancedCompatibilitySsidList = kv.get("enhanced_compatibility_ssid_list") || "";
    } else if (client === "shadowrocket") {
      c.ipv6 = boolVal(kv.get("ipv6"), false);
      g.preferIpv6 = boolVal(kv.get("prefer-ipv6"), false);
      g.bypassSystem = kv.has("bypass-system") ? boolVal(kv.get("bypass-system"), true) : true;
      g.icmpAutoReply = kv.has("icmp-auto-reply") ? boolVal(kv.get("icmp-auto-reply"), true) : true;
      g.alwaysRejectUrlRewrite = boolVal(kv.get("always-reject-url-rewrite"), false);
      g.useLocalHostItemForProxy = boolVal(kv.get("use-local-host-item-for-proxy"), false);
      g.proxyTestUrl = kv.get("proxy-test-url") || "";
      g.internetTestUrl = kv.get("internet-test-url") || "";
      g.testTimeout = intVal(kv.get("test-timeout"), "");
      g.resourceTimeout = intVal(kv.get("resource-timeout"), "");
      g.autoUpdate = boolVal(kv.get("auto-update"), false);
      g.updateUrl = kv.get("update-url") || "";
      g.skipProxy = kv.get("skip-proxy") || "";
      g.bypassTun = kv.get("bypass-tun") || "";
      g.tunExcludedRoutes = kv.get("tun-excluded-routes") || "";
      g.tunIncludedRoutes = kv.get("tun-included-routes") || "";
      g.alwaysRealIp = kv.get("always-real-ip") || "";
      g.dnsHijack = kv.get("dns-hijack") || "";
      g.privateIpAnswer = kv.get("private-ip-answer") || "";
    }
    return;
  }

  if (section === "dns") {
    if (client === "quantumultx") {
      const dnsLines = iniSectionLookup(parsed, "dns") || [];
      const servers = [];
      const policies = [];
      let doh = "",
        doq = "",
        civ4 = "",
        civ6 = "",
        noSys = false,
        noV6 = false,
        doh3 = false;
      for (const raw of dnsLines) {
        const l = raw.trim();
        if (!l || /^[#;]/.test(l)) continue;
        if (l === "no-system") noSys = true;
        else if (l === "no-ipv6") noV6 = true;
        else if (l === "prefer-doh3") doh3 = true;
        else if (/^doh-server\s*=/i.test(l)) doh = l.split("=").slice(1).join("=").trim();
        else if (/^doq-server\s*=/i.test(l)) doq = l.split("=").slice(1).join("=").trim();
        else if (/^circumvent-ipv4-answer\s*=/i.test(l)) civ4 = l.split("=").slice(1).join("=").trim();
        else if (/^circumvent-ipv6-answer\s*=/i.test(l)) civ6 = l.split("=").slice(1).join("=").trim();
        else if (/^server\s*=\s*\//i.test(l)) policies.push(l);
        else if (/^server\s*=/i.test(l)) servers.push(l.split("=").slice(1).join("=").trim());
        else policies.push(l);
      }
      d.servers = servers.join("\n");
      d.doh = doh;
      d.doq = doq;
      d.policies = policies.join("\n");
      d.circumventIpv4 = civ4;
      d.circumventIpv6 = civ6;
      d.noSystem = noSys;
      d.noIpv6 = noV6;
      d.preferDoh3 = doh3;
    } else {
      const kv = iniKV(iniSectionLookup(parsed, "General") || []);
      if (kv.has("dns-server")) d.servers = String(kv.get("dns-server"));
      if (client === "loon") {
        d.doh = kv.get("doh-server") || "";
        d.doq = kv.get("doq-server") || "";
      } else {
        d.fallback = kv.get("fallback-dns-server") || "";
        d.dnsFallbackSystem = boolVal(kv.get("dns-fallback-system"), false);
        d.dnsDirectSystem = boolVal(kv.get("dns-direct-system"), false);
        d.dnsDirectFallbackProxy = boolVal(kv.get("dns-direct-fallback-proxy"), false);
      }
      const hostLines = iniSectionLookup(parsed, "Host");
      if (hostLines) d.hosts = hostLines.join("\n");
    }
    return;
  }

  if (section === "mitm") {
    const mitmLines = iniSectionLookup(parsed, "MitM", "MITM", "mitm");
    if (!mitmLines || !mitmLines.length) {
      m.enabled = false;
    } else {
      const kv = iniKV(mitmLines);
      m.enabled = kv.has("enable") ? boolVal(kv.get("enable"), true) : true;
      m.h2 = boolVal(kv.get("h2"), false);
      m.skipCertVerify = boolVal(
        kv.get("skip-server-cert-verify") ?? kv.get("skip_validating_cert"),
        false,
      );
      if (kv.has("ca-p12") || kv.has("p12"))
        m.p12 = String(kv.get("ca-p12") ?? kv.get("p12") ?? "");
      if (kv.has("ca-passphrase") || kv.has("passphrase"))
        m.passphrase = String(kv.get("ca-passphrase") ?? kv.get("passphrase") ?? "");
      if (kv.has("hostname")) {
        m.hostname = String(kv.get("hostname"))
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
          .join("\n");
      }
    }
    return;
  }

  if (section === "rules") {
    const ruleLines = iniSectionLookup(parsed, "Rule", "filter_local") || [];
    const finalLine = ruleLines.find((l) => /^(FINAL|MATCH),/i.test(l.trim()));
    if (finalLine) {
      const target = finalLine.split(",")[1]?.trim();
      if (target) c.final = target;
    }
  }
}

export function syncSectionToConfig(client, section, text, currentConfig) {
  let parsed;
  try {
    parsed = parseConfigSection(client, section, text);
  } catch (error) {
    return { errors: [error.message], config: currentConfig, exactMatch: false };
  }

  const next = structuredClone(currentConfig);
  if (next.sectionOverrides) delete next.sectionOverrides[section];

  if (client === "mihomo") syncMihomo(section, parsed, next);
  else if (client === "singbox") syncSingbox(section, parsed, next);
  else if (client === "xray") syncXray(section, parsed, next);
  else syncIni(client, section, parsed, next);

  let exactMatch = false;
  try {
    const probe = structuredClone(next);
    if (!probe.templateId) probe.templateId = "custom";
    const compiled = compile(probe, client, { mode: "template" });
    if (!compiled.errors.length) {
      const extracted = extractConfigSection(compiled, client, section);
      if (isObjectConfig(client)) {
        exactMatch = canonicalEqual(extracted.config || {}, parsed);
      } else {
        const expected = parseIni(extracted.text || "");
        exactMatch = canonicalEqual(expected, parsed);
      }
    }
  } catch {
    exactMatch = false;
  }

  return { errors: [], config: next, exactMatch };
}
