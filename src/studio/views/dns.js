import { CLIENTS, isEntryEnabled } from "../../shared/model.js";
import { esc } from "../helpers.js";

export function createDnsViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function dnsView() {
    const c = formsFeature.cfg(),
      d = c.dns,
      client = state.project.client;
    let content;
    if (client === "singbox") {
      const active = formsFeature.currentTab("singbox-dns", "general");
      content =
        formsFeature.tabs(
          "singbox-dns",
          "DNS 配置",
          [
            ["general", "默认设置"],
            ["servers", "DNS 服务器"],
            ["rules", "DNS 规则"],
          ],
          active,
        ) +
        (active === "general"
          ? singDefaults()
          : active === "servers"
            ? singServers()
            : singDNSRules());
    } else if (client === "mihomo") {
      const active = formsFeature.currentTab("mihomo-dns", "general");
      const disabledBanner = !d.enabled
        ? '<div class="hint warn dns-disabled-banner">当前 Mihomo 内置 DNS 未启用，可在「常规 → 基础设置」中开启。</div>'
        : "";
      content = formsFeature.tabs(
        "mihomo-dns",
        "Mihomo DNS 配置",
        [
          ["general", "常规"],
          ["resolvers", "解析器"],
          ["policies", "域名策略"],
        ],
        active,
      );
      if (active === "resolvers") content += disabledBanner + mihomoResolvers();
      else if (active === "policies")
        content +=
          disabledBanner +
          formsFeature.panel(
            "按域名指定解析器",
            formsFeature.rowsWithAddEntry(
              "add-dns-policy",
              "",
              "dns.policies",
              d.policies.map((r, i) =>
                formsFeature.entryCard({
                  kind: "dns.policies",
                  id: r.id,
                  name: formsFeature.ruleDisplayName(r, "dns.policies"),
                  preview: r.domains + " → " + r.servers,
                  attrs:
                    'data-motion-key="dns-policy:' +
                    esc(r.id) +
                    '" data-sort-zone="dns.policies" data-sort-index="' +
                    i +
                    '"',
                  disabled: !isEntryEnabled(c, "dns.policies", r, i),
                  barControl: formsFeature.entrySwitchControl("dns.policies", r, i),
                  controls: formsFeature.button(
                    "删除",
                    "delete-dns-policy",
                    "small ghost danger",
                    'data-index="' + i + '"',
                  ),
                  editor:
                    '<div class="fields">' +
                    formsFeature.field(
                      "域名匹配 · 每行一个",
                      "dns.policies." + i + ".domains",
                      r.domains,
                      { area: true },
                    ) +
                    formsFeature.field(
                      "DNS 服务器 · 每行一个",
                      "dns.policies." + i + ".servers",
                      r.servers,
                      { area: true },
                    ) +
                    "</div>",
                }),
              ),
              0,
            ),
          );
      else
        content +=
          formsFeature.panel(
            "基础设置",
            d.enabled
              ? '<div class="fields">' +
                  formsFeature.field("监听地址 · listen", "dns.listen", d.listen, {
                    default: true,
                    wide: true,
                  }) +
                  formsFeature.field("解析模式 · enhanced-mode", "dns.mode", d.mode, {
                    options: [
                      ["redir-host", "真实 IP"],
                      ["fake-ip", "FakeIP"],
                    ],
                    rerender: true,
                    inline: true,
                  }) +
                  formsFeature.field(
                    "缓存算法 · cache-algorithm",
                    "dns.cacheAlgorithm",
                    d.cacheAlgorithm || "lru",
                    {
                      options: [
                        ["lru", "LRU"],
                        ["arc", "ARC"],
                      ],
                      inline: true,
                    },
                  ) +
                  "</div>" +
                  formsFeature.toggle(
                    "DNS 解析 IPv6 · dns.ipv6",
                    "dns.ipv6",
                    d.ipv6 ?? c.ipv6,
                  ) +
                  formsFeature.toggle(
                    "DNS 遵循路由规则 · respect-rules",
                    "dns.respectRules",
                    d.respectRules,
                  ) +
                  formsFeature.disclosure(
                    "mihomo-dns-more",
                    "更多解析选项",
                    formsFeature.toggle(
                      "优先使用 HTTP/3 · prefer-h3",
                      "dns.preferH3",
                      d.preferH3,
                    ) +
                      formsFeature.toggle(
                        "启用自定义 Hosts · use-hosts",
                        "dns.useHosts",
                        d.useHosts !== false,
                      ) +
                      formsFeature.toggle(
                        "读取系统 Hosts · use-system-hosts",
                        "dns.useSystemHosts",
                        d.useSystemHosts !== false,
                      ) +
                      formsFeature.toggle(
                        "直连解析遵循策略 · direct-nameserver-follow-policy",
                        "dns.directNameserverFollowPolicy",
                        d.directNameserverFollowPolicy,
                      ),
                  )
              : '<p class="section-note">已关闭 Mihomo 内置 DNS（dns.enable: false）；开启后可配置监听地址、FakeIP 与解析规则。</p>',
            formsFeature.panelSwitch("启用 DNS", "dns.enabled", d.enabled),
          ) +
          (d.enabled && d.mode === "fake-ip"
            ? formsFeature.panel(
                "FakeIP 地址与过滤",
                '<div class="fields">' +
                  formsFeature.field(
                    "IPv4 地址段 · fake-ip-range",
                    "dns.fakeip",
                    d.fakeip,
                    { default: true },
                  ) +
                  formsFeature.field(
                    "IPv6 地址段（可选）",
                    "dns.fakeip6",
                    d.fakeip6,
                  ) +
                  formsFeature.field(
                    "FakeIP TTL（秒）",
                    "dns.fakeIpTtl",
                    d.fakeIpTtl,
                    { type: "number", placeholder: "默认 1", wide: true },
                  ) +
                  formsFeature.field(
                    "过滤模式 · fake-ip-filter-mode",
                    "dns.fakeFilterMode",
                    d.fakeFilterMode || "blacklist",
                    {
                      options: [
                        ["blacklist", "黑名单"],
                        ["whitelist", "白名单"],
                        ["rule", "规则模式"],
                      ],
                      inline: true,
                    },
                  ) +
                  formsFeature.field(
                    "FakeIP 过滤列表 · fake-ip-filter",
                    "dns.fakeFilter",
                    d.fakeFilter,
                    { area: true, wide: true },
                  ) +
                  "</div>",
              )
            : "") +
          formsFeature.panel(
            d.enabled ? "备用过滤与自定义 Hosts" : "自定义 Hosts",
            (d.enabled
              ? formsFeature.disclosure(
                  "mihomo-fallback-filter",
                  "Fallback 过滤规则 · fallback-filter",
                  (!String(d.fallback || "").trim()
                    ? '<p class="section-note">需先在「解析器」标签页填写备用解析器（fallback），以下过滤规则才会输出并生效。</p>'
                    : "") +
                    formsFeature.toggle(
                      "按 GeoIP 判定是否走备用解析 · geoip",
                      "dns.fallbackGeoip",
                      d.fallbackGeoip !== false,
                    ) +
                    '<div class="fields">' +
                    formsFeature.field(
                      "GeoIP 国家代码 · geoip-code",
                      "dns.fallbackGeoipCode",
                      d.fallbackGeoipCode || "CN",
                    ) +
                    formsFeature.field(
                      "GeoSite 分类（每行一个）",
                      "dns.fallbackGeosite",
                      d.fallbackGeosite,
                      { area: true, rows: 2, placeholder: "gfw" },
                    ) +
                    formsFeature.field(
                      "IP CIDR（每行一个）",
                      "dns.fallbackIpcidr",
                      d.fallbackIpcidr,
                      { area: true, rows: 2, placeholder: "240.0.0.0/4" },
                    ) +
                    formsFeature.field(
                      "强制走备用域名（每行一个）",
                      "dns.fallbackDomain",
                      d.fallbackDomain,
                      { area: true, rows: 2, placeholder: "+.google.com" },
                    ) +
                    "</div>",
                )
              : "") +
              '<div class="fields">' +
              formsFeature.field(
                "自定义 Hosts 映射 · hosts",
                "dns.hosts",
                d.hosts,
                {
                  area: true,
                  rows: 2,
                  wide: true,
                  placeholder: "每行一条，格式为 域名 = IP 或 域名: IP，例如 dns.google = 8.8.8.8",
                },
              ) +
              "</div>",
          );
    } else if (client === "xray") {
      const active = formsFeature.currentTab("xray-dns", "general");
      content = formsFeature.tabs(
        "xray-dns",
        "Xray DNS 配置",
        [
          ["general", "常规与 FakeDNS"],
          ["servers", "DNS 服务器"],
          ["hosts", "Hosts 映射"],
        ],
        active,
      );
      if (active === "servers") content += xrayDnsServers();
      else if (active === "hosts")
        content += formsFeature.panel(
          "静态 Hosts 映射 · dns.hosts",
          formsFeature.field("域名映射（每行一条）", "dns.hosts", d.hosts, {
            area: true,
            rows: 5,
            wide: true,
            placeholder: "dns.google = 8.8.8.8（支持 domain:、full:、geosite:，多个地址用逗号分隔）",
          }),
        );
      else
        content +=
          formsFeature.panel(
            "DNS 全局设置",
            '<div class="fields">' +
              formsFeature.field(
                "查询策略 · queryStrategy",
                "dns.queryStrategy",
                d.queryStrategy || "UseIP",
                {
                  options: [
                    ["UseIP", "双栈 · UseIP"],
                    ["UseIPv4", "仅 IPv4"],
                    ["UseIPv6", "仅 IPv6"],
                  ],
                  inline: true,
                },
              ) +
              formsFeature.field("DNS 流量标签 · tag", "dns.tag", d.tag, {
                placeholder: "例如 dns-query（可选）",
              }) +
              formsFeature.field(
                "客户端子网 · clientIp",
                "dns.clientIp",
                d.clientIp,
                { placeholder: "EDNS IP（可选）" },
              ) +
              "</div>" +
              formsFeature.toggle(
                "使用系统 Hosts · useSystemHosts",
                "dns.useSystemHosts",
                d.useSystemHosts,
              ) +
              formsFeature.toggle(
                "禁用 DNS 缓存 · disableCache",
                "dns.disableCache",
                d.disableCache,
              ) +
              formsFeature.disclosure(
                "xray-dns-more",
                "回退与并发选项",
                formsFeature.toggle(
                  "禁用回退查询 · disableFallback",
                  "dns.disableFallback",
                  d.disableFallback,
                ) +
                  formsFeature.toggle(
                    "匹配域名时禁用回退 · disableFallbackIfMatch",
                    "dns.disableFallbackIfMatch",
                    d.disableFallbackIfMatch,
                  ) +
                  formsFeature.toggle(
                    "并发查询 · enableParallelQuery",
                    "dns.enableParallelQuery",
                    d.enableParallelQuery,
                  ) +
                  formsFeature.toggle(
                    "允许过期缓存兜底 · serveStale",
                    "dns.serveStale",
                    d.serveStale,
                  ) +
                  (d.serveStale
                    ? '<div class="fields">' +
                      formsFeature.field(
                        "过期保留时长（秒）· serveExpiredTTL",
                        "dns.serveExpiredTTL",
                        d.serveExpiredTTL,
                        { type: "number", placeholder: "86400" },
                      ) +
                      "</div>"
                    : ""),
              ),
          ) +
          formsFeature.panel(
            "FakeDNS 虚拟 IP 池 · fakedns",
            '<p class="section-note">自动将 fakedns 置于 DNS 服务器首位，配合入站流量嗅探还原真实域名。</p>' +
              (d.fakeDnsEnabled
                ? '<div class="fields">' +
                  formsFeature.field(
                    "IPv4 虚拟池 · ipPool",
                    "dns.fakeDnsPool4",
                    d.fakeDnsPool4 || "198.18.0.0/15",
                    { default: true },
                  ) +
                  formsFeature.field(
                    "IPv4 池大小 · poolSize",
                    "dns.fakeDnsSize4",
                    d.fakeDnsSize4 ?? 65535,
                    { type: "number", default: true },
                  ) +
                  formsFeature.field(
                    "IPv6 虚拟池（可选）",
                    "dns.fakeDnsPool6",
                    d.fakeDnsPool6,
                    { placeholder: "fc00::/18" },
                  ) +
                  formsFeature.field(
                    "IPv6 池大小",
                    "dns.fakeDnsSize6",
                    d.fakeDnsSize6 ?? 65535,
                    { type: "number" },
                  ) +
                  "</div>"
                : ""),
            formsFeature.panelSwitch("启用 FakeDNS", "dns.fakeDnsEnabled", d.fakeDnsEnabled),
          );
    } else if (client === "loon") {
      content = formsFeature.panel(
        "Loon DNS",
        '<div class="fields">' +
          formsFeature.dnsTextServerList("dns.servers", "dns-server") +
          formsFeature.field("doh-server", "dns.doh", d.doh, { wide: true }) +
          formsFeature.field("doq-server", "dns.doq", d.doq, { wide: true }) +
          formsFeature.field("[Host] 域名映射", "dns.hosts", d.hosts, {
            area: true,
            wide: true,
          }) +
          "</div>",
      );
    } else if (client === "quantumultx") {
      content = formsFeature.panel(
        "Quantumult X · [dns]",
        '<div class="fields">' +
          formsFeature.dnsTextServerList("dns.servers", "server · 每行一个") +
          formsFeature.field("doh-server", "dns.doh", d.doh, { wide: true }) +
          formsFeature.field("doq-server", "dns.doq", d.doq, { wide: true }) +
          formsFeature.field("原生 DNS 规则", "dns.policies", d.policies, {
            area: true,
            wide: true,
            placeholder: "例如 server = /*.example.cn/223.5.5.5",
          }) +
          formsFeature.field(
            "过滤 IPv4 污染应答 · circumvent-ipv4-answer",
            "dns.circumventIpv4",
            d.circumventIpv4,
            { placeholder: "127.0.0.1, 0.0.0.0" },
          ) +
          formsFeature.field(
            "过滤 IPv6 污染应答 · circumvent-ipv6-answer",
            "dns.circumventIpv6",
            d.circumventIpv6,
            { placeholder: "::1" },
          ) +
          "</div>" +
          formsFeature.toggle("忽略系统 DNS · no-system", "dns.noSystem", d.noSystem) +
          formsFeature.toggle("不解析 IPv6 · no-ipv6", "dns.noIpv6", d.noIpv6) +
          formsFeature.toggle("优先 DoH3 · prefer-doh3", "dns.preferDoh3", d.preferDoh3),
      );
    } else {
      content = formsFeature.panel(
        "Shadowrocket DNS",
        '<div class="fields">' +
          formsFeature.dnsTextServerList("dns.servers", "dns-server") +
          formsFeature.field("fallback-dns-server", "dns.fallback", d.fallback, {
            wide: true,
          }) +
          formsFeature.field("[Host] 域名映射", "dns.hosts", d.hosts, {
            area: true,
            wide: true,
          }) +
          "</div>" +
          formsFeature.toggle(
            "回退到系统 DNS · dns-fallback-system",
            "dns.dnsFallbackSystem",
            d.dnsFallbackSystem,
          ) +
          formsFeature.toggle(
            "直连使用系统 DNS · dns-direct-system",
            "dns.dnsDirectSystem",
            d.dnsDirectSystem,
          ) +
          formsFeature.toggle(
            "直连解析失败回退代理 · dns-direct-fallback-proxy",
            "dns.dnsDirectFallbackProxy",
            d.dnsDirectFallbackProxy,
          ),
      );
    }
    return (
      layoutFeature.heading(
        "DNS，各用各的语法。",
        CLIENTS[client].name +
          " 的设置独立保存，不会套用其他客户端字段。",
      ) +
      layoutFeature.withInspector(
        content + formsFeature.nativeExtensionPanel("dns", "DNS"),
      )
    );
  }

  function mihomoResolvers() {
    const resolvers = [
      ["nameservers", "上游解析器", "nameserver", "常规域名"],
      ["defaultNameservers", "引导解析器", "default-nameserver", "解析 DNS 域名"],
      ["proxyNameservers", "节点解析器", "proxy-server-nameserver", "节点域名"],
      ["directNameservers", "直连解析器", "direct-nameserver", "直连域名"],
      ["fallback", "备用解析器", "fallback", "备用查询"],
    ];
    return (
      '<div class="resolver-workspace"><div class="resolver-grid">' +
      resolvers
        .map(([key, title, fieldKey, purpose]) => {
          const path = "dns." + key;
          return (
            '<section class="resolver-group" data-resolver-path="' +
            esc(path) +
            '" aria-labelledby="resolver-' +
            key +
            '"><header class="resolver-group-title"><h2 id="resolver-' +
            key +
            '">' +
            title +
            ' <span class="label-key">' +
            fieldKey +
            '</span></h2><span class="resolver-count">' +
            formsFeature.dnsTextServerValues(path).length +
            "</span><small>" +
            purpose +
            "</small></header>" +
            formsFeature.dnsTextServerList(path, title, { hideLabel: true }) +
            "</section>"
          );
        })
        .join("") +
      "</div></div>"
    );
  }

  function xrayDnsServers() {
    const c = formsFeature.cfg(),
      d = c.dns;
    return formsFeature.panel(
      "DNS 服务器 · dns.servers",
      formsFeature.rowsWithAddEntry(
        "add-dns-server",
        "",
        "dns.servers",
        (d.servers || []).map((s, i) => {
          const p = "dns.servers." + i + ".";
          const name = String(s.address || "").trim() || "DNS 服务器";
          const preview =
            (s.port ? ":" + s.port + " · " : "") +
            (s.domains
              ? s.domains.replace(/\s+/g, ", ")
              : s.queryStrategy || "默认策略");
          return formsFeature.entryCard({
            kind: "dns.servers",
            id: s.id ?? i,
            name,
            preview,
            attrs:
              'data-motion-key="dns-server:' +
              esc(s.id ?? i) +
              '" data-sort-zone="dns.servers" data-sort-index="' +
              i +
              '"',
            disabled: !isEntryEnabled(c, "dns.servers", s, i),
            barControl: formsFeature.entrySwitchControl("dns.servers", s, i),
            controls: formsFeature.button(
              "删除",
              "delete-dns-server",
              "small ghost danger",
              'data-index="' + i + '"',
            ),
            editor:
              '<div class="fields">' +
              formsFeature.field("服务器地址 · address", p + "address", s.address, {
                placeholder: "1.1.1.1 / https+local://... / localhost",
              }) +
              formsFeature.field("端口（可选）", p + "port", s.port, {
                type: "number",
                placeholder: "53",
              }) +
              formsFeature.field(
                "独立查询策略 · queryStrategy",
                p + "queryStrategy",
                s.queryStrategy || "",
                {
                  options: [
                    ["", "跟随全局"],
                    ["UseIP", "UseIP"],
                    ["UseIPv4", "UseIPv4"],
                    ["UseIPv6", "UseIPv6"],
                  ],
                  inline: true,
                },
              ) +
              formsFeature.field(
                "优先匹配域名 · domains（每行一个）",
                p + "domains",
                s.domains,
                { area: true, rows: 2, placeholder: "geosite:cn" },
              ) +
              formsFeature.field(
                "期望返回 IP · expectIPs（每行一个）",
                p + "expectIPs",
                s.expectIPs,
                { area: true, rows: 2, placeholder: "geoip:cn" },
              ) +
              "</div>" +
              formsFeature.toggle(
                "跳过回退 · skipFallback",
                p + "skipFallback",
                s.skipFallback,
              ) +
              formsFeature.toggle(
                "最终查询 · finalQuery",
                p + "finalQuery",
                s.finalQuery,
              ),
          });
        }),
        0,
      ),
    );
  }

  function singDefaults() {
    const c = formsFeature.cfg(),
      d = c.dns;
    return formsFeature.panel(
      "默认解析设置",
      '<div class="fields">' +
        formsFeature.field("默认服务器 · final", "dns.final", d.final, {
          options: d.servers.map((s) => s.tag),
          dropdown: true,
        }) +
        formsFeature.field(
          "查询超时 · timeout",
          "dns.timeout",
          d.timeout,
          { placeholder: "例如 5s（可选）" },
        ) +
        formsFeature.field(
          "客户端子网 · client_subnet",
          "dns.clientSubnet",
          d.clientSubnet,
          { placeholder: "例如 1.0.1.0/24（可选）" },
        ) +
        formsFeature.field(
          "缓存容量 · cache_capacity",
          "dns.cacheCapacity",
          d.cacheCapacity,
          { type: "number", placeholder: "留空使用内核默认" },
        ) +
        formsFeature.field(
          "解析策略 · strategy",
          "dns.strategy",
          d.strategy || "",
          {
            options: [
              ["as_is", "原样 · as_is"],
              ["prefer_ipv4", "优先 IPv4"],
              ["prefer_ipv6", "优先 IPv6"],
              ["ipv4_only", "仅 IPv4"],
              ["ipv6_only", "仅 IPv6"],
            ],
            inline: true,
            omitValue: "as_is",
          },
        ) +
        "</div>" +
        formsFeature.toggle(
          "禁用 DNS 缓存 · disable_cache",
          "dns.cache",
          d.cache,
          "",
          { invert: true },
        ) +
        formsFeature.toggle("反向映射 · reverse_mapping", "dns.reverse", d.reverse) +
        formsFeature.toggle(
          "乐观缓存 · optimistic",
          "dns.optimistic",
          d.optimistic,
        ) +
        formsFeature.toggle(
          "禁用缓存过期 · disable_expire",
          "dns.disableExpire",
          d.disableExpire,
        ),
    );
  }

  function singServers() {
    const c = formsFeature.cfg(),
      d = c.dns;
    const detourOptions = [
      ["", "DIRECT"],
      ...formsFeature.policies().filter((x) => !["REJECT", "DIRECT"].includes(x)),
    ];
    return formsFeature.panel(
      "DNS 服务器",
      formsFeature.rowsWithAddEntry(
        "add-dns-server",
        "",
        "dns.servers",
        d.servers.map((s, i) => {
          const p = "dns.servers." + i + ".";
          const name = String(s.tag || "").trim() || s.type || s.server;
          const previewTarget =
            s.type === "fakeip"
              ? s.inet4 || s.inet6 || "FakeIP"
              : s.type === "local"
                ? "系统解析"
                : s.type === "hosts"
                  ? s.hostsPath || (s.predefined ? "静态 Hosts" : "Hosts")
                  : s.type === "dhcp"
                    ? s.interfaceName || "自动网卡"
                    : s.server || "未填写地址";
          const preview =
            s.type +
            " · " +
            previewTarget +
            (s.detour ? " → " + s.detour : "");
          return formsFeature.entryCard({
            kind: "dns.servers",
            id: s.id ?? i,
            name,
            preview,
            attrs:
              'data-motion-key="dns-server:' +
              esc(s.id ?? i) +
              '" data-sort-zone="dns.servers" data-sort-index="' +
              i +
              '"',
            disabled: !isEntryEnabled(c, "dns.servers", s, i),
            barControl: formsFeature.entrySwitchControl("dns.servers", s, i),
            controls: formsFeature.button(
              "删除",
              "delete-dns-server",
              "small ghost danger",
              'data-index="' + i + '"',
            ),
            editor:
              '<div class="fields">' +
              formsFeature.field("标签 · tag", p + "tag", s.tag) +
              formsFeature.field("服务器类型", p + "type", s.type, {
                options: [
                  ["udp", "UDP"],
                  ["tcp", "TCP"],
                  ["https", "DoH · HTTPS"],
                  ["tls", "DoT · TLS"],
                  ["quic", "DoQ · QUIC"],
                  ["h3", "DoH3"],
                  ["local", "系统解析"],
                  ["hosts", "Hosts · 静态映射"],
                  ["dhcp", "DHCP · 自动发现"],
                  ["fakeip", "FakeIP"],
                ],
                rerender: true,
                dropdown: true,
              }) +
              (s.type === "fakeip"
                ? formsFeature.field("IPv4 地址段", p + "inet4", s.inet4, {
                    default: true,
                  }) +
                  formsFeature.field("IPv6 地址段", p + "inet6", s.inet6, {
                    default: true,
                  })
                : s.type === "local"
                  ? ""
                  : s.type === "hosts"
                    ? formsFeature.field(
                        "静态映射 · predefined（每行一条）",
                        p + "predefined",
                        s.predefined,
                        {
                          area: true,
                          rows: 3,
                          wide: true,
                          placeholder: "dns.google = 8.8.8.8, 8.8.4.4",
                        },
                      ) +
                      formsFeature.field(
                        "Hosts 文件路径 · path（可选）",
                        p + "hostsPath",
                        s.hostsPath,
                        { wide: true, placeholder: "例如 /etc/hosts" },
                      )
                    : s.type === "dhcp"
                      ? formsFeature.field(
                          "监听网卡 · interface（可选）",
                          p + "interfaceName",
                          s.interfaceName,
                          { placeholder: "留空自动检测" },
                        ) +
                        formsFeature.field(
                          "出站 · detour",
                          p + "detour",
                          s.detour === "DIRECT" ? "" : s.detour || "",
                          {
                            options: detourOptions,
                            dropdown: true,
                          },
                        )
                      : formsFeature.field(
                          "服务器地址 · IP 或域名",
                          p + "server",
                          s.server,
                        ) +
                        formsFeature.field("端口", p + "port", s.port, {
                          type: "number",
                        }) +
                        (["https", "h3"].includes(s.type)
                          ? formsFeature.field("请求路径", p + "path", s.path, {
                              default: true,
                            })
                          : "") +
                        formsFeature.field(
                          "出站 · detour",
                          p + "detour",
                          s.detour === "DIRECT" ? "" : s.detour || "",
                          {
                            options: detourOptions,
                            dropdown: true,
                          },
                        ) +
                        formsFeature.field(
                          "域名解析器",
                          p + "resolver",
                          s.resolver,
                          {
                            options: [
                              ["", "跟随路由默认"],
                              ...d.servers
                                .filter((x) => x.id !== s.id && x.type !== "fakeip")
                                .map((x) => x.tag),
                            ],
                            dropdown: true,
                          },
                        )) +
              "</div>",
          });
        }),
        0,
      ),
    );
  }

  function singDNSRules() {
    const c = formsFeature.cfg(),
      d = c.dns;
    return (
      '<div class="dns-rule-list">' +
      formsFeature.rowsWithAddEntry(
        "add-dns-rule",
        "",
        "dns.rules",
        d.rules.map((r, i) =>
          r.type === "custom"
            ? formsFeature.configFragmentCard(r, {
                attrs:
                  'data-dns-rule-id="' +
                  esc(r.id) +
                  '" data-sort-zone="dns.rules" data-sort-index="' +
                  i +
                  '"',
                stateKey: formsFeature.entryKey("dns.rules", r.id),
                nameAttrs: 'data-bind="dns.rules.' + i + '.name"',
                editorAttrs: 'data-bind="dns.rules.' + i + '.values"',
                scope: "dns-rule",
                summaryName: formsFeature.ruleDisplayName(r, "dns.rules"),
                disabled: !isEntryEnabled(c, "dns.rules", r, i),
                barControl: formsFeature.entrySwitchControl("dns.rules", r, i),
                controls: formsFeature.button(
                  "删除",
                  "delete-dns-rule",
                  "small ghost danger",
                  'data-index="' + i + '"',
                ),
              })
            : formsFeature.entryCard({
                kind: "dns.rules",
                id: r.id,
                name: formsFeature.ruleDisplayName(r, "dns.rules"),
                preview:
                  r.type +
                  " · " +
                  r.values +
                  " → " +
                  (r.action === "reject" ? "reject" : r.server),
                attrs:
                  'data-dns-rule-id="' +
                  esc(r.id) +
                  '" data-sort-zone="dns.rules" data-sort-index="' +
                  i +
                  '"',
                disabled: !isEntryEnabled(c, "dns.rules", r, i),
                barControl: formsFeature.entrySwitchControl("dns.rules", r, i),
                controls: formsFeature.button(
                  "删除",
                  "delete-dns-rule",
                  "small ghost danger",
                  'data-index="' + i + '"',
                ),
                editor:
                  '<div class="fields">' +
                  formsFeature.field(
                    "匹配字段",
                    "dns.rules." + i + ".type",
                    r.type,
                    {
                      rerender: true,
                      dropdown: true,
                      options: [
                        ["domain_suffix", "domain_suffix（域名后缀）"],
                        ["domain", "domain（完整域名）"],
                        ["domain_keyword", "domain_keyword（域名关键词）"],
                        ["domain_regex", "domain_regex（域名正则）"],
                        ["query_type", "query_type（查询类型 A / AAAA）"],
                        ["rule_set", "rule_set（规则集标签）"],
                        ["clash_mode", "clash_mode（客户端模式）"],
                        ["network", "network（网络类型）"],
                        ["protocol", "protocol（协议）"],
                        ...(r.type === "native"
                          ? [["native", "native（客户端原生规则）"]]
                          : []),
                      ],
                    },
                  ) +
                  (r.action === "route"
                    ? formsFeature.field(
                        "目标 DNS 服务器",
                        "dns.rules." + i + ".server",
                        r.server,
                        { options: d.servers.map((s) => s.tag), dropdown: true },
                      )
                    : "") +
                  formsFeature.field(
                    "动作",
                    "dns.rules." + i + ".action",
                    r.action,
                    {
                      options: [
                        ["route", "指定服务器"],
                        ["reject", "拒绝"],
                      ],
                      rerender: true,
                      inline: true,
                    },
                  ) +
                  formsFeature.field(
                    "匹配内容 · 每行一个",
                    "dns.rules." + i + ".values",
                    r.values,
                    { area: true, wide: true },
                  ) +
                  "</div>" +
                  formsFeature.toggle(
                    "此规则不缓存 · disable_cache",
                    "dns.rules." + i + ".disableCache",
                    r.disableCache,
                  ) +
                  formsFeature.toggle(
                    "禁用乐观缓存 · disable_optimistic_cache",
                    "dns.rules." + i + ".disableOptimisticCache",
                    r.disableOptimisticCache,
                  ) +
                  formsFeature.disclosure(
                    "dns-rule-more-" + r.id,
                    "更多规则参数",
                    '<div class="fields">' +
                      formsFeature.field(
                        "重写 TTL（秒）· rewrite_ttl",
                        "dns.rules." + i + ".rewriteTtl",
                        r.rewriteTtl,
                        { type: "number", placeholder: "留空不重写" },
                      ) +
                      formsFeature.field(
                        "客户端子网 · client_subnet",
                        "dns.rules." + i + ".clientSubnet",
                        r.clientSubnet,
                        { placeholder: "例如 1.0.1.0/24（可选）" },
                      ) +
                      "</div>",
                  ),
              }),
        ),
        0,
      ) +
      "</div>" +
      '<div class="hint">DNS 规则与流量分流分别管理。规则集 tag 可以在生成配置的 rule_set 中查看。</div>'
    );
  }

  return { dnsView, singDefaults, singServers, singDNSRules };
}
