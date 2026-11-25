import { CLIENTS } from "../../shared/model.js";

export function createGeneralViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function generalView() {
    const client = state.project.client;
    const c = formsFeature.cfg();
    const g = (c.general ??= {});
    let content = "";

    if (client === "mihomo") {
      const active = formsFeature.currentTab("mihomo-general", "core");
      content = formsFeature.tabs(
        "mihomo-general",
        "Mihomo 常规设置",
        [
          ["core", "核心与连接"],
          ["sniffer", "域名嗅探"],
          ["geo", "Geo 与 NTP"],
        ],
        active,
      );
      if (active === "sniffer") {
        content += formsFeature.panel(
          "域名嗅探 · sniffer",
          '<p class="section-note">从 TLS/HTTP/QUIC 流量中还原真实域名，提升分流与 FakeIP 准确性。</p>' +
            (g.snifferEnable
              ? '<div class="dns-toggles">' +
                formsFeature.toggle(
                  "解析纯 IP 流量 · parse-pure-ip",
                  "general.snifferParsePureIp",
                  g.snifferParsePureIp !== false,
                ) +
                formsFeature.toggle(
                  "强制 DNS 映射 · force-dns-mapping",
                  "general.snifferForceDnsMapping",
                  g.snifferForceDnsMapping !== false,
                ) +
                formsFeature.toggle(
                  "覆盖目标地址 · override-destination",
                  "general.snifferOverrideDestination",
                  g.snifferOverrideDestination,
                ) +
                '</div><div class="fields">' +
                formsFeature.field(
                  "HTTP 嗅探端口",
                  "general.snifferHttpPorts",
                  g.snifferHttpPorts,
                  { placeholder: "80, 8080-8880" },
                ) +
                formsFeature.field(
                  "TLS 嗅探端口",
                  "general.snifferTlsPorts",
                  g.snifferTlsPorts,
                  { placeholder: "443, 8443" },
                ) +
                formsFeature.field(
                  "QUIC 嗅探端口",
                  "general.snifferQuicPorts",
                  g.snifferQuicPorts,
                  { placeholder: "443, 8443" },
                ) +
                formsFeature.field(
                  "强制嗅探域名 · force-domain",
                  "general.snifferForceDomain",
                  g.snifferForceDomain,
                  { area: true, rows: 2, wide: true, placeholder: "+.v2ex.com" },
                ) +
                formsFeature.field(
                  "跳过嗅探域名 · skip-domain",
                  "general.snifferSkipDomain",
                  g.snifferSkipDomain,
                  { area: true, rows: 2, wide: true, placeholder: "Mijia Cloud" },
                ) +
                "</div>"
              : ""),
          formsFeature.panelSwitch("启用域名嗅探", "general.snifferEnable", g.snifferEnable),
        );
      } else if (active === "geo") {
        content +=
          formsFeature.panel(
            "GeoData 数据库",
            formsFeature.toggle(
              "启用 GeoData 模式 · geodata-mode",
              "general.geodataMode",
              g.geodataMode,
            ) +
              '<div class="fields">' +
              formsFeature.field(
                "加载器 · geodata-loader",
                "general.geodataLoader",
                g.geodataLoader || "standard",
                {
                  options: [
                    ["standard", "标准 · standard"],
                    ["memconservative", "省内存 · memconservative"],
                  ],
                  inline: true,
                },
              ) +
              formsFeature.field(
                "GeoSite 匹配器",
                "general.geositeMatcher",
                g.geositeMatcher || "succinct",
                {
                  options: [
                    ["succinct", "succinct"],
                    ["mph", "mph"],
                  ],
                  inline: true,
                },
              ) +
              "</div>" +
              formsFeature.toggle(
                "自动更新 Geo 数据库 · geo-auto-update",
                "general.geoAutoUpdate",
                g.geoAutoUpdate,
              ) +
              (g.geoAutoUpdate
                ? '<div class="fields">' +
                  formsFeature.field(
                    "更新间隔（小时）",
                    "general.geoUpdateInterval",
                    g.geoUpdateInterval ?? 24,
                    { type: "number" },
                  ) +
                  "</div>"
                : "") +
              formsFeature.disclosure(
                "mihomo-geox-url",
                "自定义 Geo 数据库下载地址 · geox-url",
                '<div class="fields">' +
                  formsFeature.field("GeoIP URL", "general.geoxGeoip", g.geoxGeoip, {
                    placeholder: "https://.../geoip.dat",
                  }) +
                  formsFeature.field("GeoSite URL", "general.geoxGeosite", g.geoxGeosite, {
                    placeholder: "https://.../geosite.dat",
                  }) +
                  formsFeature.field("MMDB URL", "general.geoxMmdb", g.geoxMmdb, {
                    placeholder: "https://.../country.mmdb",
                  }) +
                  formsFeature.field("ASN URL", "general.geoxAsn", g.geoxAsn, {
                    placeholder: "https://.../GeoLite2-ASN.mmdb",
                  }) +
                  "</div>",
              ),
          ) +
          formsFeature.panel(
            "NTP 时间同步 · ntp",
            g.ntpEnable
              ? '<div class="fields">' +
                formsFeature.field("NTP 服务器", "general.ntpServer", g.ntpServer, {
                  default: true,
                }) +
                formsFeature.field("端口", "general.ntpPort", g.ntpPort ?? 123, {
                  type: "number",
                  default: true,
                }) +
                formsFeature.field(
                  "同步间隔（分钟）",
                  "general.ntpInterval",
                  g.ntpInterval ?? 30,
                  { type: "number" },
                ) +
                formsFeature.field(
                  "出站代理 · dialer-proxy",
                  "general.ntpDialerProxy",
                  g.ntpDialerProxy,
                  { placeholder: "留空直连" },
                ) +
                "</div>" +
                formsFeature.toggle(
                  "写入系统时间 · write-to-system",
                  "general.ntpWriteToSystem",
                  g.ntpWriteToSystem,
                )
              : "",
            formsFeature.panelSwitch("启用 NTP 同步", "general.ntpEnable", g.ntpEnable),
          );
      } else {
        content +=
          formsFeature.panel(
            "运行模式与日志",
            '<div class="fields">' +
              formsFeature.field("运行模式 · mode", "general.mode", g.mode || "rule", {
                options: [
                  ["rule", "规则分流"],
                  ["global", "全局代理"],
                  ["direct", "全局直连"],
                ],
                inline: true,
              }) +
              formsFeature.field(
                "进程匹配 · find-process-mode",
                "general.findProcessMode",
                g.findProcessMode || "strict",
                {
                  options: [
                    ["strict", "strict"],
                    ["always", "always"],
                    ["off", "off"],
                  ],
                  inline: true,
                },
              ) +
              formsFeature.field(
                "日志级别 · log-level",
                "logLevel",
                c.logLevel === "warn" ? "warning" : c.logLevel || "info",
                {
                  options: [
                    ["debug", "debug"],
                    ["info", "info"],
                    ["warning", "warning"],
                    ["error", "error"],
                    ["silent", "silent"],
                  ],
                  inline: true,
                },
              ) +
              "</div>" +
              formsFeature.toggle("启用 IPv6 · ipv6", "ipv6", c.ipv6) +
              formsFeature.toggle(
                "统一延迟测速 · unified-delay",
                "general.unifiedDelay",
                g.unifiedDelay,
              ) +
              formsFeature.toggle(
                "TCP 并发连接 · tcp-concurrent",
                "general.tcpConcurrent",
                g.tcpConcurrent,
              ),
          ) +
          formsFeature.panel(
            "状态持久化 · profile",
            formsFeature.toggle(
              "记住手动选择的节点 · store-selected",
              "general.storeSelected",
              g.storeSelected !== false,
            ) +
              formsFeature.toggle(
                "持久化 FakeIP 映射 · store-fake-ip",
                "general.storeFakeIp",
                g.storeFakeIp !== false,
              ) +
              formsFeature.toggle(
                "外部资源 ETag 缓存 · etag-support",
                "general.etagSupport",
                g.etagSupport !== false,
              ),
          ) +
          formsFeature.panel(
            "连接与指纹",
            '<div class="fields">' +
              formsFeature.field(
                "全局 TLS 指纹 · global-client-fingerprint",
                "general.globalClientFingerprint",
                g.globalClientFingerprint || "",
                {
                  options: [
                    ["none", "none"],
                    ["chrome", "chrome"],
                    ["firefox", "firefox"],
                    ["safari", "safari"],
                    ["ios", "ios"],
                    ["android", "android"],
                    ["edge", "edge"],
                    ["360", "360"],
                    ["qq", "qq"],
                    ["random", "random"],
                  ],
                  dropdown: true,
                  omitValue: "none",
                },
              ) +
              formsFeature.field("全局 User-Agent", "general.globalUa", g.globalUa, {
                placeholder: "clash.meta",
              }) +
              formsFeature.field(
                "出站网卡 · interface-name",
                "general.interfaceName",
                g.interfaceName,
                { placeholder: "留空自动检测" },
              ) +
              formsFeature.field(
                "路由标记 · routing-mark",
                "general.routingMark",
                g.routingMark,
                { type: "number", placeholder: "Linux 可选" },
              ) +
              "</div>" +
              formsFeature.disclosure(
                "mihomo-keepalive",
                "TCP Keep-Alive 参数",
                formsFeature.toggle(
                  "禁用 Keep-Alive · disable-keep-alive",
                  "general.disableKeepAlive",
                  g.disableKeepAlive,
                ) +
                  '<div class="fields">' +
                  formsFeature.field(
                    "空闲触发（秒）· keep-alive-idle",
                    "general.keepAliveIdle",
                    g.keepAliveIdle,
                    { type: "number", placeholder: "15" },
                  ) +
                  formsFeature.field(
                    "探测间隔（秒）· keep-alive-interval",
                    "general.keepAliveInterval",
                    g.keepAliveInterval,
                    { type: "number", placeholder: "15" },
                  ) +
                  "</div>",
              ),
          );
      }
    } else if (client === "singbox") {
      content =
        formsFeature.panel(
          "日志 · log",
          formsFeature.toggle("禁用日志 · disabled", "general.logDisabled", g.logDisabled) +
            '<div class="fields">' +
            formsFeature.field("日志级别 · level", "logLevel", c.logLevel || "info", {
              options: ["trace", "debug", "info", "warn", "error", "fatal", "panic"],
              dropdown: true,
            }) +
            formsFeature.field("日志输出文件 · output", "general.logOutput", g.logOutput, {
              placeholder: "留空输出到控制台",
            }) +
            "</div>" +
            formsFeature.toggle(
              "日志时间戳 · timestamp",
              "general.logTimestamp",
              g.logTimestamp !== false,
            ),
        ) +
        formsFeature.panel(
          "缓存文件 · experimental.cache_file",
          g.cacheEnabled !== false
            ? '<div class="fields">' +
                formsFeature.field("缓存文件路径 · path", "general.cachePath", g.cachePath, {
                  placeholder: "cache.db",
                }) +
                formsFeature.field("缓存 ID · cache_id", "general.cacheId", g.cacheId, {
                  placeholder: "多实例隔离标识（可选）",
                }) +
                "</div>" +
                formsFeature.toggle(
                  "持久化 DNS 缓存 · store_dns",
                  "general.storeDns",
                  g.storeDns,
                ) +
                formsFeature.toggle(
                  "持久化 FakeIP 缓存 · store_fakeip",
                  "general.storeFakeIp",
                  g.storeFakeIp,
                ) +
                formsFeature.disclosure(
                  "singbox-cache-more",
                  "更多缓存文件参数",
                  '<div class="fields">' +
                    formsFeature.field(
                      "缓冲区大小 · buffer_size",
                      "general.cacheBufferSize",
                      g.cacheBufferSize,
                      { placeholder: "例如 64k（可选）" },
                    ) +
                    formsFeature.field(
                      "刷盘间隔 · flush_interval",
                      "general.cacheFlushInterval",
                      g.cacheFlushInterval,
                      { placeholder: "例如 1m（可选）" },
                    ) +
                    "</div>",
                )
            : '<p class="section-note">已禁用持久化缓存文件（cache.db）；内存 DNS 缓存仍可在「DNS」页面单独控制。</p>',
          formsFeature.panelSwitch(
            "启用缓存文件",
            "general.cacheEnabled",
            g.cacheEnabled !== false,
          ),
        ) +
        formsFeature.panel(
          "根证书存储 · certificate.store",
          "",
          formsFeature.choiceSlider(
            "general.certStore",
            g.certStore || "",
            [
              ["system", "system"],
              ["mozilla", "mozilla"],
              ["chrome", "chrome"],
              ["none", "none"],
            ],
            { label: "证书来源 · store", omitValue: "system" },
          ),
        ) +
        formsFeature.panel(
          "NTP 时间同步 · ntp",
          g.ntpEnabled
            ? '<div class="fields">' +
              formsFeature.field("服务器地址 · server", "general.ntpServer", g.ntpServer, {
                default: true,
              }) +
              formsFeature.field("端口 · server_port", "general.ntpPort", g.ntpPort ?? 123, {
                type: "number",
                default: true,
              }) +
              formsFeature.field("同步间隔 · interval", "general.ntpInterval", g.ntpInterval, {
                placeholder: "30m",
              }) +
              formsFeature.field(
                "出站 · detour",
                "general.ntpDetour",
                g.ntpDetour === "DIRECT" ? "" : g.ntpDetour || "",
                {
                  options: [
                    ["", "DIRECT"],
                    ...formsFeature
                      .policies()
                      .filter((x) => !["REJECT", "DIRECT"].includes(x)),
                  ],
                  dropdown: true,
                },
              ) +
              formsFeature.field(
                "域名解析器 · domain_resolver",
                "general.ntpDomainResolver",
                g.ntpDomainResolver,
                {
                  options: [
                    ["", "跟随路由默认"],
                    ...(c.dns?.servers || [])
                      .filter((s) => s.type !== "fakeip")
                      .map((s) => s.tag),
                  ],
                  dropdown: true,
                },
              ) +
              "</div>" +
              formsFeature.toggle(
                "同步写入系统时间 · write_to_system",
                "general.ntpWriteToSystem",
                g.ntpWriteToSystem,
              )
            : "",
          formsFeature.panelSwitch("启用 NTP 同步", "general.ntpEnabled", g.ntpEnabled),
        );
    } else if (client === "xray") {
      content =
        formsFeature.panel(
          "日志 · log",
          '<div class="fields">' +
            formsFeature.field(
              "日志级别 · loglevel",
              "logLevel",
              c.logLevel === "warn" ? "warning" : c.logLevel || "warning",
              {
                options: [
                  ["debug", "debug"],
                  ["info", "info"],
                  ["warning", "warning"],
                  ["error", "error"],
                  ["none", "none"],
                ],
                inline: true,
              },
            ) +
            formsFeature.field(
              "地址脱敏 · maskAddress",
              "general.maskAddress",
              g.maskAddress || "",
              {
                options: [
                  ["", "不脱敏"],
                  ["quarter", "quarter"],
                  ["half", "half"],
                  ["full", "full"],
                ],
                inline: true,
              },
            ) +
            formsFeature.field("访问日志路径 · access", "general.logAccess", g.logAccess, {
              placeholder: "留空输出到标准输出",
            }) +
            formsFeature.field("错误日志路径 · error", "general.logError", g.logError, {
              placeholder: "留空输出到标准错误",
            }) +
            "</div>" +
            formsFeature.toggle("记录 DNS 查询日志 · dnsLog", "general.dnsLog", g.dnsLog),
        ) +
        formsFeature.panel(
          "连接策略 · policy (level 0)",
          '<div class="fields">' +
            formsFeature.field(
              "握手超时（秒）· handshake",
              "general.policyHandshake",
              g.policyHandshake ?? 4,
              { type: "number", default: true },
            ) +
            formsFeature.field(
              "空闲超时（秒）· connIdle",
              "general.policyConnIdle",
              g.policyConnIdle ?? 300,
              { type: "number", default: true },
            ) +
            formsFeature.field(
              "上行关闭等待（秒）· uplinkOnly",
              "general.policyUplinkOnly",
              g.policyUplinkOnly ?? 2,
              { type: "number", default: true },
            ) +
            formsFeature.field(
              "下行关闭等待（秒）· downlinkOnly",
              "general.policyDownlinkOnly",
              g.policyDownlinkOnly ?? 5,
              { type: "number", default: true },
            ) +
            formsFeature.field(
              "连接缓冲区（KB）· bufferSize",
              "general.policyBufferSize",
              g.policyBufferSize,
              { type: "number", placeholder: "留空使用内核默认" },
            ) +
            "</div>",
        ) +
        formsFeature.panel(
          "节点连接观测 · observatory",
          '<p class="section-note">为 leastPing / leastLoad 负载均衡提供周期测速数据。</p>' +
            (g.observatoryEnabled
              ? '<div class="fields">' +
                formsFeature.field(
                  "观测模式",
                  "general.observatoryMode",
                  g.observatoryMode || "observatory",
                  {
                    options: [
                      ["observatory", "标准探测 · observatory"],
                      ["burstObservatory", "突发测速 · burstObservatory"],
                    ],
                    rerender: true,
                    inline: true,
                  },
                ) +
                formsFeature.field(
                  "探测 URL",
                  "general.observatoryProbeUrl",
                  g.observatoryProbeUrl,
                  { default: true },
                ) +
                formsFeature.field(
                  "探测间隔",
                  "general.observatoryProbeInterval",
                  g.observatoryProbeInterval,
                  { placeholder: "1m", default: true },
                ) +
                (g.observatoryMode === "burstObservatory"
                  ? formsFeature.field(
                      "采样次数 · samplingCount",
                      "general.burstSamplingCount",
                      g.burstSamplingCount ?? 3,
                      { type: "number" },
                    ) +
                    formsFeature.field(
                      "单次超时 · timeout",
                      "general.burstTimeout",
                      g.burstTimeout,
                      { placeholder: "5s" },
                    )
                  : "") +
                formsFeature.field(
                  "观测出站前缀 · subjectSelector（每行一个）",
                  "general.observatorySubjectSelector",
                  g.observatorySubjectSelector,
                  { area: true, rows: 2, wide: true, placeholder: "例如 proxy" },
                ) +
                "</div>" +
                (g.observatoryMode !== "burstObservatory"
                  ? formsFeature.toggle(
                      "并发测速 · enableConcurrency",
                      "general.observatoryConcurrency",
                      g.observatoryConcurrency,
                    )
                  : "")
              : ""),
          formsFeature.panelSwitch(
            "启用连接观测",
            "general.observatoryEnabled",
            g.observatoryEnabled,
          ),
        );
    } else if (client === "loon") {
      content =
        formsFeature.panel(
          "网络与共享 · [General]",
          '<div class="fields">' +
            formsFeature.field(
              "IP 模式 · ip-mode",
              "dns.ipMode",
              c.dns?.ipMode || "v4-only",
              {
                options: ["v4-only", "dual", "prefer-v4", "prefer-v6", "v6-only"],
                inline: true,
              },
            ) +
            "</div>" +
            formsFeature.toggle(
              "允许 UDP 转发 · allow-udp-proxy",
              "general.allowUdpProxy",
              g.allowUdpProxy !== false,
            ) +
            formsFeature.toggle(
              "允许局域网共享 · allow-wifi-access",
              "general.allowWifiAccess",
              g.allowWifiAccess,
            ) +
            (g.allowWifiAccess
              ? '<div class="fields">' +
                formsFeature.field(
                  "HTTP 共享端口 · wifi-access-http-port",
                  "general.wifiHttpPort",
                  g.wifiHttpPort ?? 7222,
                  { type: "number" },
                ) +
                formsFeature.field(
                  "SOCKS5 共享端口 · wifi-access-socket5-port",
                  "general.wifiSocksPort",
                  g.wifiSocksPort ?? 7221,
                  { type: "number" },
                ) +
                "</div>"
              : "") +
            formsFeature.toggle("禁用 STUN · disable-stun", "general.disableStun", g.disableStun) +
            formsFeature.toggle(
              "启用 DNS 劫持 · enable-dns-hijack",
              "general.enableDnsHijack",
              g.enableDnsHijack,
            ),
        ) +
        formsFeature.panel(
          "测速与解析器",
          '<div class="fields">' +
            formsFeature.field("节点测速地址 · proxy-test-url", "general.proxyTestUrl", g.proxyTestUrl) +
            formsFeature.field("网络检测地址 · internet-test-url", "general.internetTestUrl", g.internetTestUrl) +
            formsFeature.field("测速超时（秒）· test-timeout", "general.testTimeout", g.testTimeout ?? 5, {
              type: "number",
            }) +
            formsFeature.field("资源解析器 · resource-parser", "general.resourceParser", g.resourceParser) +
            formsFeature.field("SSID 触发器 · ssid-trigger", "general.ssidTrigger", g.ssidTrigger, {
              wide: true,
              placeholder: '"HomeWiFi":DIRECT',
            }) +
            "</div>",
        ) +
        formsFeature.panel(
          "跳过与绕过名单",
          '<div class="fields">' +
            formsFeature.field("跳过代理 · skip-proxy", "general.skipProxy", g.skipProxy, {
              area: true,
              rows: 2,
              wide: true,
              placeholder: "192.168.0.0/16, 10.0.0.0/8, localhost, *.local",
            }) +
            formsFeature.field("绕过 TUN · bypass-tun", "general.bypassTun", g.bypassTun, {
              area: true,
              rows: 2,
              wide: true,
              placeholder: "10.0.0.0/8, 127.0.0.0/8, 192.168.0.0/16",
            }) +
            formsFeature.field("强制真实 IP · real-ip", "general.realIp", g.realIp, {
              area: true,
              rows: 2,
              wide: true,
              placeholder: "*.srv.nintendo.net, *.stun.playstation.net",
            }) +
            "</div>",
        );
    } else if (client === "quantumultx") {
      content =
        formsFeature.panel(
          "节点检测与资源 · [general]",
          '<div class="fields">' +
            formsFeature.field("节点测速地址 · server_check_url", "general.serverCheckUrl", g.serverCheckUrl) +
            formsFeature.field(
              "测速超时（毫秒）· server_check_timeout",
              "general.serverCheckTimeout",
              g.serverCheckTimeout,
              { type: "number", placeholder: "3000" },
            ) +
            formsFeature.field("网络检测地址 · network_check_url", "general.networkCheckUrl", g.networkCheckUrl) +
            formsFeature.field("节点归属地检测 · geo_location_checker", "general.geoLocationChecker", g.geoLocationChecker) +
            formsFeature.field("资源解析器 · resource_parser_url", "general.resourceParserUrl", g.resourceParserUrl) +
            formsFeature.field("配置图标 URL · profile_img_url", "general.profileImgUrl", g.profileImgUrl) +
            formsFeature.field("测速 User-Agent", "general.serverCheckUserAgent", g.serverCheckUserAgent) +
            formsFeature.field("DoH User-Agent", "general.dohUserAgent", g.dohUserAgent) +
            "</div>",
        ) +
        formsFeature.panel(
          "行为与回退策略",
          '<div class="fields">' +
            formsFeature.field(
              "拒绝域名行为 · dns_reject_domain_behavior",
              "general.dnsRejectDomainBehavior",
              g.dnsRejectDomainBehavior || "loopback",
              {
                options: [
                  ["loopback", "loopback"],
                  ["nxdomain", "nxdomain"],
                ],
                inline: true,
              },
            ) +
            formsFeature.field(
              "UDP 不支持行为",
              "general.udpPolicyNotSupportedBehavior",
              g.udpPolicyNotSupportedBehavior || "",
              {
                options: [
                  ["REJECT", "REJECT"],
                  ["DIRECT", "DIRECT"],
                ],
                inline: true,
                omitValue: "REJECT",
              },
            ) +
            formsFeature.field("UDP 回退策略 · fallback_udp_policy", "general.fallbackUdpPolicy", g.fallbackUdpPolicy) +
            formsFeature.field("运行模式触发 · running_mode_trigger", "general.runningModeTrigger", g.runningModeTrigger, {
              placeholder: "filter, filter, wifi1:all_direct",
            }) +
            "</div>" +
            formsFeature.toggle("ICMP 自动回复 · icmp_auto_reply", "general.icmpAutoReply", g.icmpAutoReply),
        ) +
        formsFeature.panel(
          "排除列表与名单",
          '<div class="fields">' +
            formsFeature.field("排除 DNS 域名 · dns_exclusion_list", "general.dnsExclusionList", g.dnsExclusionList, {
              area: true,
              rows: 2,
              wide: true,
            }) +
            formsFeature.field("排除路由 · excluded_routes", "general.excludedRoutes", g.excludedRoutes, {
              area: true,
              rows: 2,
              wide: true,
            }) +
            formsFeature.field("UDP 白名单 · udp_whitelist", "general.udpWhitelist", g.udpWhitelist, {
              placeholder: "1-442, 444-65535",
            }) +
            formsFeature.field("UDP 丢弃列表 · udp_drop_list", "general.udpDropList", g.udpDropList, {
              placeholder: "STUN",
            }) +
            formsFeature.field("暂停代理 SSID", "general.ssidSuspendedList", g.ssidSuspendedList) +
            formsFeature.field("增强兼容 SSID", "general.enhancedCompatibilitySsidList", g.enhancedCompatibilitySsidList) +
            "</div>",
        );
    } else {
      content =
        formsFeature.panel(
          "核心网络 · [General]",
          formsFeature.toggle("启用 IPv6 · ipv6", "ipv6", c.ipv6) +
            formsFeature.toggle("优先使用 IPv6 · prefer-ipv6", "general.preferIpv6", g.preferIpv6) +
            formsFeature.toggle("绕过系统流量 · bypass-system", "general.bypassSystem", g.bypassSystem !== false) +
            formsFeature.toggle("ICMP 自动回复 · icmp-auto-reply", "general.icmpAutoReply", g.icmpAutoReply !== false) +
            formsFeature.toggle(
              "始终拒绝 URL 重写 · always-reject-url-rewrite",
              "general.alwaysRejectUrlRewrite",
              g.alwaysRejectUrlRewrite,
            ) +
            formsFeature.toggle(
              "代理使用本地 Host · use-local-host-item-for-proxy",
              "general.useLocalHostItemForProxy",
              g.useLocalHostItemForProxy,
            ),
        ) +
        formsFeature.panel(
          "测速与更新",
          '<div class="fields">' +
            formsFeature.field("节点测速地址 · proxy-test-url", "general.proxyTestUrl", g.proxyTestUrl) +
            formsFeature.field("网络检测地址 · internet-test-url", "general.internetTestUrl", g.internetTestUrl) +
            formsFeature.field("测速超时（秒）· test-timeout", "general.testTimeout", g.testTimeout, {
              type: "number",
            }) +
            formsFeature.field("资源超时（秒）· resource-timeout", "general.resourceTimeout", g.resourceTimeout, {
              type: "number",
            }) +
            formsFeature.field("配置更新地址 · update-url", "general.updateUrl", g.updateUrl, {
              wide: true,
            }) +
            "</div>" +
            formsFeature.toggle("自动更新配置 · auto-update", "general.autoUpdate", g.autoUpdate),
        ) +
        formsFeature.panel(
          "跳过代理与路由",
          '<div class="fields">' +
            formsFeature.field("跳过代理 · skip-proxy", "general.skipProxy", g.skipProxy, {
              area: true,
              rows: 2,
              wide: true,
            }) +
            formsFeature.field("绕过 TUN · bypass-tun", "general.bypassTun", g.bypassTun, {
              area: true,
              rows: 2,
              wide: true,
            }) +
            formsFeature.field("TUN 排除路由 · tun-excluded-routes", "general.tunExcludedRoutes", g.tunExcludedRoutes, {
              area: true,
              rows: 2,
            }) +
            formsFeature.field("TUN 包含路由 · tun-included-routes", "general.tunIncludedRoutes", g.tunIncludedRoutes, {
              area: true,
              rows: 2,
            }) +
            formsFeature.field("强制真实 IP · always-real-ip", "general.alwaysRealIp", g.alwaysRealIp, {
              area: true,
              rows: 2,
              wide: true,
            }) +
            formsFeature.field("DNS 劫持 · dns-hijack", "general.dnsHijack", g.dnsHijack, {
              placeholder: "8.8.8.8:53, 8.8.4.4:53",
            }) +
            formsFeature.field("私有 IP 应答 · private-ip-answer", "general.privateIpAnswer", g.privateIpAnswer) +
            "</div>",
        );
    }

    return (
      layoutFeature.heading(
        "常规设置",
        CLIENTS[client].name + " 核心运行、日志与全局参数。",
      ) +
      layoutFeature.withInspector(
        content + formsFeature.nativeExtensionPanel("general", "常规设置"),
      )
    );
  }

  return { generalView };
}
