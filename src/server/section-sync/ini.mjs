import { boolVal, iniKV, iniSectionLookup, intVal } from "./helpers.mjs";

export function syncIni(client, section, parsed, c) {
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
      const genLines = iniSectionLookup(parsed, "General");
      if (genLines) {
        const kv = iniKV(genLines);
        d.servers = kv.has("dns-server") ? String(kv.get("dns-server")) : "";
        if (client === "loon") {
          d.doh = kv.get("doh-server") || "";
          d.doq = kv.get("doq-server") || "";
        } else {
          d.fallback = kv.get("fallback-dns-server") || "";
          d.dnsFallbackSystem = boolVal(kv.get("dns-fallback-system"), false);
          d.dnsDirectSystem = boolVal(kv.get("dns-direct-system"), false);
          d.dnsDirectFallbackProxy = boolVal(kv.get("dns-direct-fallback-proxy"), false);
        }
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

