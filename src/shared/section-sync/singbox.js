import { tx } from "../i18n.js";
import {
  SINGBOX_INBOUND_TYPES,
  SINGBOX_OUTBOUND_TYPES,
  uid,
  newSingboxInbound,
} from "../model.js";
import {
  SINGBOX_DNS_RULE_MATCH_KEYS,
  SINGBOX_HYSTERIA2_OUTBOUND_KEYS,
  SINGBOX_PROTOCOL_OUTBOUND_KEYS,
  SINGBOX_REMOVED_OUTBOUND_TYPES,
  SINGBOX_SERVERLESS_OUTBOUND_TYPES,
  classifySingboxRuleType,
  extractSingboxDialerFields,
  formatDuration,
  parseDurationSeconds,
  tagAlias,
} from "../compiler/shared.js";
import { boolVal, hostsStr, intVal, listStr, preserveOmittedGroups, syncGroupMembers } from "./helpers.js";

const SINGBOX_INBOUND_TYPE_SET = new Set(SINGBOX_INBOUND_TYPES.map(([t]) => t));
const SINGBOX_PROTOCOL_KEY_SET = new Set(SINGBOX_PROTOCOL_OUTBOUND_KEYS);
const SINGBOX_DNS_RULE_MATCH_KEYS_WITH_RANGE = [...SINGBOX_DNS_RULE_MATCH_KEYS, "port_range"];

function syncUrltestInterval(raw, fallback) {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  const s = String(raw ?? "").trim();
  if (!s) return fallback;
  if (/^\d+s$/.test(s)) return Number(s.slice(0, -1));
  if (/^\d+$/.test(s)) return Number(s);
  if (formatDuration(s, "") === s) return s;
  return parseDurationSeconds(s) ?? fallback;
}

function normalizeInboundNetwork(rawNetwork) {
  if (Array.isArray(rawNetwork)) {
    const parts = rawNetwork.map((v) => String(v || "").trim().toLowerCase()).filter(Boolean);
    if (parts.includes("tcp") && parts.includes("udp")) return "";
    return parts[0] || "";
  }
  if (!rawNetwork) return "";
  const s = String(rawNetwork).trim();
  const parts = s.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (parts.includes("tcp") && parts.includes("udp")) return "";
  return s;
}

export function syncSingbox(section, parsed, c, options = {}) {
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
          port: s.server_port !== undefined ? intVal(s.server_port, "") : "",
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
      d.rules = dns.rules.map((r, idx) => {
        let type;
        let values;
        if (r && typeof r === "object" && r.type !== "logical" && r.port_range !== undefined) {
          const matched = SINGBOX_DNS_RULE_MATCH_KEYS_WITH_RANGE.filter((k) => r[k] !== undefined);
          if (matched.every((k) => k === "port" || k === "port_range")) {
            type = "port";
            const singlePorts = r.port !== undefined ? [r.port].flat().map(String) : [];
            const rangePorts = [r.port_range]
              .flat()
              .map((v) => String(v).replace(":", "-"));
            values = [...singlePorts, ...rangePorts].join("\n");
          } else {
            type = "custom";
          }
        } else {
          type = classifySingboxRuleType(r, SINGBOX_DNS_RULE_MATCH_KEYS, {
            allowRuleSetClashMode: true,
            fallback: "custom",
          });
          if (type !== "custom") values = listStr(r[type]);
        }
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
          values,
          server: r.server || d.final || "",
          action: [
            "route",
            "evaluate",
            "respond",
            "reject",
            "route-options",
            "predefined",
          ].includes(r.action)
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
    const prev = c.inbounds || [];
    c.inbounds = parsed.inbounds.map((inb, idx) => {
      const existing = prev.find((x) => x.tag && x.tag === inb.tag);
      if (!inb || typeof inb !== "object" || !SINGBOX_INBOUND_TYPE_SET.has(inb.type)) {
        return {
          ...newSingboxInbound("custom", idx + 1),
          id: existing?.id || uid(),
          name: inb?.tag || inb?.type || tx("自定义入站", "Custom Inbound"),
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
          network: normalizeInboundNetwork(inb.network),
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
      p.ui = clash.external_ui ? String(clash.external_ui) : "";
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
    const extraNodeNames = options.extraNodeNames || new Set();
    const nodeTags = new Set([
      ...(options.mode === "template" ? [] : (c.nodes || []).map((n) => n.tag || n.name)),
      ...extraNodeNames,
    ]);
    const protocolTypes = new Set(
      SINGBOX_OUTBOUND_TYPES.map(([t]) => t).filter(
        (t) => !["select", "url-test", "direct", "custom"].includes(t),
      ),
    );
    const managedOutbounds = parsed.outbounds.filter(
      (o) =>
        o &&
        typeof o === "object" &&
        !SINGBOX_REMOVED_OUTBOUND_TYPES.has(o.type) &&
        !nodeTags.has(o.tag),
    );
    if (managedOutbounds.length) {
      const mapped = managedOutbounds.map((o) => {
        const existing = prev.find((x) => x.name === o.tag || x.nativeTag === o.tag);
        if (["selector", "urltest"].includes(o.type)) {
          const membersRaw = (o.outbounds || []).map((t) => tagAlias(String(t)));
          return {
            id: existing?.id || uid(),
            name: String(o.tag || ""),
            type: o.type === "selector" ? "select" : "url-test",
            ...syncGroupMembers(membersRaw, existing, c, nodeTags, "PROXY", extraNodeNames),
            ...(existing?.omitWhenEmpty ? { omitWhenEmpty: true } : {}),
            ...(existing?.requireMembers ? { requireMembers: true } : {}),
            filter: existing?.filter || "",
            excludeFilter: existing?.excludeFilter || "",
            url: o.url ? String(o.url) : existing?.url || "https://www.gstatic.com/generate_204",
            interval: syncUrltestInterval(o.interval, existing?.interval || 300),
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
          const excludeKeys =
            o.type === "ssh"
              ? new Set([...SINGBOX_PROTOCOL_KEY_SET, "user"])
              : o.type === "hysteria2"
                ? new Set([...SINGBOX_PROTOCOL_KEY_SET, ...SINGBOX_HYSTERIA2_OUTBOUND_KEYS])
                : SINGBOX_PROTOCOL_KEY_SET;
          const rest = Object.fromEntries(
            Object.entries(o).filter(([k]) => !excludeKeys.has(k)),
          );
          let hyFields = {};
          if (o.type === "hysteria2") {
            const obfsObj = o.obfs && typeof o.obfs === "object" && !Array.isArray(o.obfs) ? o.obfs : null;
            const obfsRest = obfsObj
              ? Object.fromEntries(
                  Object.entries(obfsObj).filter(([k]) => k !== "type" && k !== "password"),
                )
              : null;
            if (obfsRest && Object.keys(obfsRest).length) rest.obfs = obfsRest;

            const tlsObj = o.tls && typeof o.tls === "object" && !Array.isArray(o.tls) ? o.tls : null;
            let tlsEnabled = false;
            let tlsServerName = "";
            let tlsInsecure = false;
            let tlsAlpn = "";
            if (tlsObj) {
              const tlsRest = {};
              for (const [k, v] of Object.entries(tlsObj)) {
                if (k === "enabled") {
                  if (v === true) tlsEnabled = true;
                  else tlsRest.enabled = v;
                } else if (k === "server_name" && typeof v === "string" && v.trim()) {
                  tlsServerName = v.trim();
                } else if (k === "insecure" && v === true) {
                  tlsInsecure = true;
                } else if (k === "alpn" && Array.isArray(v) && v.length) {
                  tlsAlpn = listStr(v);
                } else {
                  tlsRest[k] = v;
                }
              }
              if (Object.keys(tlsRest).length) rest.tls = tlsRest;
            }
            hyFields = {
              serverPorts: Array.isArray(o.server_ports) ? o.server_ports.join("\n") : "",
              hopInterval: o.hop_interval ? String(o.hop_interval) : "",
              hopIntervalMax: o.hop_interval_max ? String(o.hop_interval_max) : "",
              upMbps: intVal(o.up_mbps, ""),
              downMbps: intVal(o.down_mbps, ""),
              bbrProfile: o.bbr_profile ? String(o.bbr_profile) : "",
              obfsType: obfsObj?.type ? String(obfsObj.type) : "",
              obfsPassword: obfsObj?.password ? String(obfsObj.password) : "",
              tlsEnabled,
              tlsServerName,
              tlsInsecure,
              tlsAlpn,
            };
          }
          const serverless = SINGBOX_SERVERLESS_OUTBOUND_TYPES.has(o.type);
          return {
            id: existing?.id || uid(),
            name: String(o.tag || ""),
            type: o.type,
            includeSubscriptions: [],
            filter: "",
            excludeFilter: "",
            members: [],
            server: serverless ? "" : o.server ? String(o.server) : "",
            serverPort: serverless ? "" : (o.server_port ?? ""),
            username:
              o.type === "ssh"
                ? o.user
                  ? String(o.user)
                  : ""
                : o.username
                  ? String(o.username)
                  : "",
            password: o.password ? String(o.password) : "",
            uuid: o.uuid ? String(o.uuid) : "",
            method: o.method ? String(o.method) : "",
            network: o.network ? String(o.network) : "",
            ...hyFields,
            ...extractSingboxDialerFields(o, tagAlias, { basicOnly: true }),
            values: Object.keys(rest).length ? JSON.stringify(rest, null, 2) : "",
            nativeObject: o,
            nativeTag: o.tag,
          };
        }
        return {
          id: existing?.id || uid(),
          name: String(o.tag || o.type || tx("自定义出站", "Custom Outbound")),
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
      c.groups = preserveOmittedGroups(prev, mapped, options.baselineGroupNames);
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

