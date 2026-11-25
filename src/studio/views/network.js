import { CLIENTS } from "../../shared/model.js";
import { esc } from "../helpers.js";

export function createNetworkViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function inboundView() {
    const client = state.project.client,
      c = formsFeature.cfg(),
      i = c.inbound,
      sg = client === "singbox";
    let content;

    if (client === "xray") {
      const xrayCard = (entry, index) => {
        const attrs =
          'data-motion-key="inbound:' +
          esc(entry) +
          '" data-sort-zone="inbound.entries" data-sort-index="' +
          index +
          '"';
        if (entry === "socks") {
          return formsFeature.entryCard({
            kind: "inbound.entries",
            id: entry,
            name: "SOCKS5 入站",
            preview: (i.socks ? "已启用" : "未启用") + " · " + i.socksListen + ":" + i.socksPort,
            cardClass: "sortable-card",
            attrs,
            disabled: !i.socks,
            actionsWidth: 46,
            barControl: formsFeature.panelSwitch("启用 SOCKS5 入站", "inbound.socks", i.socks),
            editor:
              '<p class="section-note">本机 SOCKS5 代理端口，支持 TCP 与 UDP 转发。</p>' +
              (i.socks
                ? '<div class="fields">' +
                  formsFeature.field("监听地址 · listen", "inbound.socksListen", i.socksListen, {
                    default: true,
                  }) +
                  formsFeature.field("端口 · port", "inbound.socksPort", i.socksPort, {
                    type: "number",
                    default: true,
                  }) +
                  formsFeature.field(
                    "认证方式 · auth",
                    "inbound.socksAuth",
                    i.socksAuth || "noauth",
                    {
                      options: [
                        ["noauth", "无需认证 · noauth"],
                        ["password", "密码认证 · password"],
                      ],
                      rerender: true,
                      inline: true,
                    },
                  ) +
                  (i.socksAuth === "password"
                    ? formsFeature.field("用户名", "inbound.socksUsername", i.socksUsername, {
                        sensitive: true,
                      }) +
                      formsFeature.field("密码", "inbound.socksPassword", i.socksPassword, {
                        type: "password",
                        sensitive: true,
                      })
                    : "") +
                  "</div>" +
                  formsFeature.toggle("允许 UDP 转发 · udp", "inbound.socksUdp", i.socksUdp !== false)
                : ""),
          });
        }
        if (entry === "http") {
          return formsFeature.entryCard({
            kind: "inbound.entries",
            id: entry,
            name: "HTTP 入站",
            preview: (i.http ? "已启用" : "未启用") + " · " + i.httpListen + ":" + i.httpPort,
            cardClass: "sortable-card",
            attrs,
            disabled: !i.http,
            actionsWidth: 46,
            barControl: formsFeature.panelSwitch("启用 HTTP 入站", "inbound.http", i.http),
            editor:
              '<p class="section-note">本机 HTTP / HTTPS 代理端口。</p>' +
              (i.http
                ? '<div class="fields">' +
                  formsFeature.field("监听地址 · listen", "inbound.httpListen", i.httpListen, {
                    default: true,
                  }) +
                  formsFeature.field("端口 · port", "inbound.httpPort", i.httpPort, {
                    type: "number",
                    default: true,
                  }) +
                  formsFeature.field("认证用户名（可选）", "inbound.httpUsername", i.httpUsername, {
                    sensitive: true,
                  }) +
                  formsFeature.field("认证密码", "inbound.httpPassword", i.httpPassword, {
                    type: "password",
                    sensitive: true,
                  }) +
                  "</div>" +
                  formsFeature.toggle(
                    "允许透明代理 · allowTransparent",
                    "inbound.httpAllowTransparent",
                    i.httpAllowTransparent,
                  )
                : ""),
          });
        }
        if (entry === "tun") {
          return formsFeature.entryCard({
            kind: "inbound.entries",
            id: entry,
            name: "TUN 虚拟网卡",
            preview: (i.tun ? "已启用" : "未启用") + " · " + (i.tunName || "xray0"),
            cardClass: "sortable-card",
            attrs,
            disabled: !i.tun,
            actionsWidth: 46,
            barControl: formsFeature.panelSwitch("启用 TUN 入站", "inbound.tun", i.tun),
            editor:
              '<p class="section-note">运行 Xray 客户端时需要管理员 / root 网络权限。</p>' +
              (i.tun
                ? '<div class="fields">' +
                  formsFeature.field("网卡名称 · name", "inbound.tunName", i.tunName, {
                    default: true,
                  }) +
                  formsFeature.field("MTU", "inbound.tunMtu", i.tunMtu ?? 1500, {
                    type: "number",
                    default: true,
                  }) +
                  formsFeature.field(
                    "网关地址 · gateway（每行一个）",
                    "inbound.tunGateway",
                    i.tunGateway,
                    { area: true, rows: 2, placeholder: "172.19.0.1/30" },
                  ) +
                  formsFeature.field(
                    "网卡 DNS · dns（每行一个）",
                    "inbound.tunDns",
                    i.tunDns,
                    { area: true, rows: 2, placeholder: "172.19.0.2" },
                  ) +
                  formsFeature.field(
                    "自动出站网卡 · autoOutboundsInterface",
                    "inbound.tunAutoOutboundsInterface",
                    i.tunAutoOutboundsInterface,
                    { wide: true, placeholder: "留空自动选择" },
                  ) +
                  "</div>" +
                  formsFeature.toggle(
                    "自动接管系统 DNS · autoSystemDnsToGateway",
                    "inbound.tunAutoSystemDns",
                    i.tunAutoSystemDns,
                  )
                : ""),
          });
        }
        return formsFeature.entryCard({
          kind: "inbound.entries",
          id: entry,
          name: "本地 DNS 入站",
          preview:
            (i.dnsInbound ? "已启用" : "未启用") + " · " + i.dnsListen + ":" + i.dnsPort,
          cardClass: "sortable-card",
          attrs,
          disabled: !i.dnsInbound,
          actionsWidth: 46,
          barControl: formsFeature.panelSwitch(
            "启用本地 DNS 隧道入站",
            "inbound.dnsInbound",
            i.dnsInbound,
          ),
          editor:
            '<p class="section-note">将发往本机 DNS 端口的查询转发到 Xray 内置 dns-out（FakeDNS 常用）。</p>' +
            (i.dnsInbound
              ? '<div class="fields">' +
                formsFeature.field("监听地址 · listen", "inbound.dnsListen", i.dnsListen, {
                  default: true,
                }) +
                formsFeature.field("监听端口 · port", "inbound.dnsPort", i.dnsPort ?? 1053, {
                  type: "number",
                  default: true,
                }) +
                formsFeature.field("目标 DNS · address", "inbound.dnsAddress", i.dnsAddress, {
                  default: true,
                }) +
                formsFeature.field("目标端口", "inbound.dnsTargetPort", i.dnsTargetPort ?? 53, {
                  type: "number",
                  default: true,
                }) +
                formsFeature.field(
                  "传输协议 · network",
                  "inbound.dnsNetwork",
                  i.dnsNetwork || "tcp,udp",
                  {
                    options: [
                      ["tcp,udp", "TCP + UDP"],
                      ["udp", "仅 UDP"],
                      ["tcp", "仅 TCP"],
                    ],
                    inline: true,
                  },
                ) +
                "</div>"
              : ""),
        });
      };

      const entries = formsFeature.uiEntryOrder("inboundEntries");
      content =
        '<div id="inbound-list">' +
        entries.map((entry, index) => xrayCard(entry, index)).join("") +
        formsFeature.panel(
          "入站流量嗅探 · sniffing",
          '<p class="section-note">自动应用于 SOCKS、HTTP 与 TUN 入站，识别真实目标域名。</p>' +
            (i.sniffEnabled !== false
              ? '<div class="fields">' +
                formsFeature.field(
                  "嗅探协议 · destOverride",
                  "inbound.sniffDestOverride",
                  i.sniffDestOverride || "http,tls,quic",
                  {
                    options: [
                      ["http,tls,quic", "HTTP/TLS/QUIC"],
                      ["fakedns+others", "FakeDNS + 全部"],
                      ["fakedns", "仅 FakeDNS"],
                      ["http,tls", "HTTP/TLS"],
                    ],
                    inline: true,
                  },
                ) +
                formsFeature.field(
                  "排除嗅探域名 · domainsExcluded（每行一个）",
                  "inbound.sniffDomainsExcluded",
                  i.sniffDomainsExcluded,
                  { area: true, rows: 2, wide: true },
                ) +
                "</div>" +
                formsFeature.toggle(
                  "仅用于路由分流 · routeOnly",
                  "inbound.sniffRouteOnly",
                  i.sniffRouteOnly,
                ) +
                formsFeature.toggle(
                  "仅使用元数据 · metadataOnly",
                  "inbound.sniffMetadataOnly",
                  i.sniffMetadataOnly,
                )
              : ""),
          formsFeature.panelSwitch(
            "启用流量嗅探",
            "inbound.sniffEnabled",
            i.sniffEnabled !== false,
          ),
        ) +
        formsFeature.nativeExtensionPanel("inbounds", "入站") +
        "</div>";
    } else if (["mihomo", "singbox"].includes(client)) {
      const inboundPanel = (entry, index) => {
        const attrs =
          'data-motion-key="inbound:' +
          esc(entry) +
          '" data-sort-zone="inbound.entries" data-sort-index="' +
          index +
          '"';
        if (entry === "mixed") {
          return formsFeature.entryCard({
            kind: "inbound.entries",
            id: entry,
            name: "Mixed 入站",
            preview: (i.mixed ? "已启用" : "未启用") + " · " + i.listen + ":" + i.port,
            cardClass: "sortable-card",
            attrs,
            disabled: !i.mixed,
            actionsWidth: 46,
            barControl: formsFeature.panelSwitch("启用 Mixed", "inbound.mixed", i.mixed),
            editor:
              '<p class="section-note">HTTP 与 SOCKS 共用一个监听端口。</p>' +
              (i.mixed
                ? '<div class="fields">' +
                  formsFeature.field("监听地址", "inbound.listen", i.listen, {
                    default: true,
                  }) +
                  formsFeature.field("端口", "inbound.port", i.port, {
                    type: "number",
                    default: true,
                  }) +
                  formsFeature.field(
                    "认证用户名（可选）",
                    "inbound.username",
                    i.username,
                    { sensitive: true },
                  ) +
                  formsFeature.field(
                    "认证密码",
                    "inbound.password",
                    i.password,
                    { type: "password", sensitive: true },
                  ) +
                  "</div>"
                : "") +
              (!sg
                ? formsFeature.toggle(
                    "允许局域网连接 · allow-lan",
                    "inbound.allowLan",
                    i.allowLan,
                  ) +
                  formsFeature.disclosure(
                    "mihomo-inbound-more",
                    "独立端口与访问控制",
                    '<div class="fields">' +
                      formsFeature.field(
                        "HTTP 端口 · port",
                        "inbound.httpPort",
                        i.httpPort,
                        { type: "number", placeholder: "可选" },
                      ) +
                      formsFeature.field(
                        "SOCKS5 端口 · socks-port",
                        "inbound.socksPort",
                        i.socksPort,
                        { type: "number", placeholder: "可选" },
                      ) +
                      formsFeature.field(
                        "Redir 端口 · redir-port",
                        "inbound.redirPort",
                        i.redirPort,
                        { type: "number", placeholder: "Linux 可选" },
                      ) +
                      formsFeature.field(
                        "TProxy 端口 · tproxy-port",
                        "inbound.tproxyPort",
                        i.tproxyPort,
                        { type: "number", placeholder: "Linux 可选" },
                      ) +
                      (i.allowLan
                        ? formsFeature.field(
                            "允许局域网网段 · lan-allowed-ips",
                            "inbound.lanAllowedIps",
                            i.lanAllowedIps,
                            { area: true, rows: 2, placeholder: "0.0.0.0/0" },
                          ) +
                          formsFeature.field(
                            "禁止局域网网段 · lan-disallowed-ips",
                            "inbound.lanDisallowedIps",
                            i.lanDisallowedIps,
                            { area: true, rows: 2, placeholder: "192.168.0.3/32" },
                          )
                        : "") +
                      formsFeature.field(
                        "跳过认证网段 · skip-auth-prefixes",
                        "inbound.skipAuthPrefixes",
                        i.skipAuthPrefixes,
                        {
                          area: true,
                          rows: 2,
                          wide: true,
                          placeholder: "127.0.0.1/8",
                        },
                      ) +
                      "</div>" +
                      formsFeature.toggle(
                        "入站 TCP Fast Open · inbound-tfo",
                        "inbound.inboundTfo",
                        i.inboundTfo,
                      ) +
                      formsFeature.toggle(
                        "入站 MPTCP · inbound-mptcp",
                        "inbound.inboundMptcp",
                        i.inboundMptcp,
                      ),
                  )
                : formsFeature.disclosure(
                    "singbox-mixed-more",
                    "更多 Mixed 参数",
                    formsFeature.toggle(
                      "自动设置系统代理 · set_system_proxy",
                      "inbound.setSystemProxy",
                      i.setSystemProxy,
                    ) +
                      formsFeature.toggle(
                        "TCP Fast Open · tcp_fast_open",
                        "inbound.tcpFastOpen",
                        i.tcpFastOpen,
                      ) +
                      formsFeature.toggle(
                        "TCP MultiPath · tcp_multi_path",
                        "inbound.tcpMultiPath",
                        i.tcpMultiPath,
                      ) +
                      formsFeature.toggle(
                        "UDP 分片 · udp_fragment",
                        "inbound.udpFragment",
                        i.udpFragment,
                      ),
                  )),
          });
        }
        return formsFeature.entryCard({
          kind: "inbound.entries",
          id: entry,
          name: "TUN 虚拟网卡",
          preview:
            (i.tun ? "已启用" : "未启用") + " · " + (i.device || "自动设备"),
          cardClass: "sortable-card",
          attrs,
          disabled: !i.tun,
          actionsWidth: 46,
          barControl: formsFeature.panelSwitch("启用 TUN", "inbound.tun", i.tun),
          editor:
            '<p class="section-note">运行客户端时需要相应的系统网络权限。</p>' +
            (i.tun
              ? '<div class="fields">' +
                formsFeature.field(
                  "设备名称（留空自动选择）",
                  "inbound.device",
                  i.device,
                ) +
                formsFeature.field("MTU", "inbound.mtu", i.mtu, {
                  type: "number",
                  default: true,
                }) +
                (sg
                  ? formsFeature.field(
                      "网卡地址 · 每行一个",
                      "inbound.address",
                      i.address,
                      { area: true, default: true, wide: true },
                    ) +
                    formsFeature.field(
                      "DNS 模式 · dns_mode",
                      "inbound.dnsMode",
                      i.dnsMode,
                      {
                        options: [
                          ["hijack", "hijack"],
                          ["native", "native"],
                          ["disabled", "disabled"],
                        ],
                        inline: true,
                      },
                    )
                  : formsFeature.field(
                      "协议栈 · stack",
                      "inbound.stack",
                      i.stack,
                      {
                        options: ["mixed", "system", "gvisor"],
                        inline: true,
                      },
                    )) +
                "</div>" +
                formsFeature.toggle(
                  "自动路由 · auto-route",
                  "inbound.autoRoute",
                  i.autoRoute,
                ) +
                formsFeature.toggle(
                  "严格路由 · strict-route",
                  "inbound.strictRoute",
                  i.strictRoute,
                ) +
                (sg
                  ? formsFeature.disclosure(
                      "singbox-tun-more",
                      "更多 TUN 路由与性能参数",
                      '<div class="fields">' +
                        formsFeature.field(
                          "排除路由网段 · route_exclude_address",
                          "inbound.routeExclude",
                          i.routeExclude,
                          { area: true, rows: 2, placeholder: "192.168.0.0/16" },
                        ) +
                        formsFeature.field(
                          "仅代理路由网段 · route_address",
                          "inbound.routeAddress",
                          i.routeAddress,
                          { area: true, rows: 2, placeholder: "留空代理全部" },
                        ) +
                        formsFeature.field(
                          "UDP 超时 · udp_timeout",
                          "inbound.udpTimeout",
                          i.udpTimeout,
                          { placeholder: "5m" },
                        ) +
                        "</div>" +
                        formsFeature.toggle(
                          "自动重定向 · auto_redirect",
                          "inbound.autoRedirect",
                          i.autoRedirect,
                        ) +
                        formsFeature.toggle(
                          "UDP 映射 · udp_mapping",
                          "inbound.udpMapping",
                          i.udpMapping,
                        ),
                    )
                  : formsFeature.disclosure(
                      "mihomo-tun-more",
                      "更多 TUN 参数",
                      '<div class="fields">' +
                        formsFeature.field(
                          "DNS 劫持 · dns-hijack（每行一个）",
                          "inbound.dnsHijack",
                          i.dnsHijack || "any:53",
                          { area: true, rows: 2 },
                        ) +
                        formsFeature.field(
                          "排除路由网段 · route-exclude-address",
                          "inbound.routeExclude",
                          i.routeExclude,
                          { area: true, rows: 2, placeholder: "192.168.0.0/16" },
                        ) +
                        formsFeature.field(
                          "UDP 超时（秒）· udp-timeout",
                          "inbound.udpTimeout",
                          i.udpTimeout,
                          { type: "number", placeholder: "300" },
                        ) +
                        "</div>" +
                        formsFeature.toggle(
                          "自动检测出站网卡 · auto-detect-interface",
                          "inbound.autoDetectInterface",
                          i.autoDetectInterface !== false,
                        ) +
                        formsFeature.toggle(
                          "自动重定向 · auto-redirect",
                          "inbound.autoRedirect",
                          i.autoRedirect,
                        ) +
                        formsFeature.toggle(
                          "独立端点 NAT · endpoint-independent-nat",
                          "inbound.endpointIndependentNat",
                          i.endpointIndependentNat,
                        ) +
                        formsFeature.toggle("启用 GSO 聚合 · gso", "inbound.gso", i.gso),
                    ))
              : "") +
            (sg
              ? '<div class="hint">sing-box 1.15 不使用 TUN stack 字段；网卡地址通过 address 配置。</div>'
              : ""),
        });
      };
      const inboundEntries = formsFeature.uiEntryOrder("inboundEntries");
      content =
        '<div id="inbound-list">' +
        formsFeature.rowsWithAddEntry(
          "add-tun",
          "",
          "inbound.entries",
          inboundEntries.map((entry, index) => inboundPanel(entry, index)),
          inboundEntries.length,
        ) +
        formsFeature.nativeExtensionPanel("inbounds", "入站") +
        "</div>";
    } else
      content = formsFeature.panel(
        CLIENTS[client].name + " 网络接管",
        '<div class="hint">此客户端由应用管理系统 VPN 与本地代理监听。本编辑器不会向它写入 tun 或 mixed-in 对象。</div>',
      );
    return (
      layoutFeature.heading(
        "入站与网络接管。",
        CLIENTS[client].name + " 独立配置；预填值均可修改。",
      ) + layoutFeature.withInspector(content)
    );
  }

  function panelView() {
    const client = state.project.client,
      c = formsFeature.cfg(),
      p = c.panel,
      sg = client === "singbox";
    let content;
    if (client === "xray") {
      content =
        formsFeature.panel(
          "控制 API · api",
          '<p class="section-note">提供 gRPC 管理接口供客户端界面或脚本查询状态与流量。</p>' +
            (p.enabled
              ? '<div class="fields">' +
                formsFeature.field("API 标签 · tag", "panel.apiTag", p.apiTag || "api", {
                  default: true,
                }) +
                formsFeature.field(
                  "监听地址 · listen",
                  "panel.listen",
                  p.listen || "127.0.0.1:10085",
                  { default: true },
                ) +
                formsFeature.field(
                  "启用服务 · services（每行一个）",
                  "panel.services",
                  p.services,
                  {
                    area: true,
                    rows: 3,
                    wide: true,
                    placeholder: "HandlerService\nLoggerService\nStatsService\nRoutingService",
                  },
                ) +
                "</div>"
              : ""),
          formsFeature.panelSwitch("启用 Xray 控制 API", "panel.enabled", p.enabled),
        ) +
        formsFeature.panel(
          "流量统计 · stats & policy.system",
          formsFeature.toggle("启用流量统计模块 · stats", "panel.statsEnabled", p.statsEnabled) +
            formsFeature.toggle(
              "统计入站上行 · statsInboundUplink",
              "panel.statsInboundUplink",
              p.statsInboundUplink,
            ) +
            formsFeature.toggle(
              "统计入站下行 · statsInboundDownlink",
              "panel.statsInboundDownlink",
              p.statsInboundDownlink,
            ) +
            formsFeature.toggle(
              "统计出站上行 · statsOutboundUplink",
              "panel.statsOutboundUplink",
              p.statsOutboundUplink,
            ) +
            formsFeature.toggle(
              "统计出站下行 · statsOutboundDownlink",
              "panel.statsOutboundDownlink",
              p.statsOutboundDownlink,
            ),
        ) +
        formsFeature.panel(
          "Prometheus 指标 · metrics",
          p.metricsEnabled
            ? '<div class="fields">' +
              formsFeature.field(
                "指标标签 · tag",
                "panel.metricsTag",
                p.metricsTag || "metrics",
                { default: true },
              ) +
              formsFeature.field(
                "监听地址 · listen",
                "panel.metricsListen",
                p.metricsListen || "127.0.0.1:11111",
                { default: true },
              ) +
              "</div>"
            : "",
          formsFeature.panelSwitch("启用指标导出 · metrics", "panel.metricsEnabled", p.metricsEnabled),
        );
    } else if (["mihomo", "singbox"].includes(client)) {
      content =
        formsFeature.panel(
          sg ? "Clash API 兼容面板" : "外部控制器与面板",
          p.enabled
            ? '<div class="fields">' +
              formsFeature.field("监听地址", "panel.listen", p.listen, {
                default: true,
              }) +
              '<div class="field"><span>访问 Token / secret</span><div class="inline-input"><input type="password" data-bind="panel.secret" value="' +
              esc(p.secret) +
              '" autocomplete="off" aria-label="面板 Token">' +
              formsFeature.button("生成", "generate-token") +
              "</div><small>不会写入浏览器持久存储；完整配置会包含。</small></div>" +
              formsFeature.field("面板目录 · external-ui", "panel.ui", p.ui, {
                default: true,
              }) +
              formsFeature.field("面板下载地址（可选）", "panel.url", p.url, {
                help: "填写你信任的面板压缩包地址。",
              }) +
              (sg
                ? formsFeature.field(
                    "面板下载出站 · external_ui_download_detour",
                    "panel.downloadDetour",
                    p.downloadDetour,
                    {
                      options: [
                        ["", "默认"],
                        ...formsFeature.policies().filter((x) => x !== "REJECT"),
                      ],
                      dropdown: true,
                    },
                  ) +
                  formsFeature.field(
                    "默认模式 · default_mode",
                    "panel.defaultMode",
                    p.defaultMode || "",
                    {
                      options: [
                        ["", "默认"],
                        ["rule", "rule"],
                        ["global", "global"],
                        ["direct", "direct"],
                      ],
                      inline: true,
                    },
                  )
                : formsFeature.field(
                    "面板子目录名 · external-ui-name",
                    "panel.uiName",
                    p.uiName,
                    { placeholder: "例如 xd" },
                  )) +
              "</div>" +
              formsFeature.disclosure(
                "panel-more-" + client,
                "CORS 与扩展监听",
                '<div class="fields">' +
                  (!sg
                    ? formsFeature.field(
                        "TLS 监听地址 · external-controller-tls",
                        "panel.tlsListen",
                        p.tlsListen,
                        { placeholder: "127.0.0.1:9443" },
                      ) +
                      formsFeature.field(
                        "Unix Socket · external-controller-unix",
                        "panel.unix",
                        p.unix,
                        { placeholder: "mihomo.sock" },
                      ) +
                      formsFeature.field(
                        "外部 DoH · external-doh-server",
                        "panel.dohServer",
                        p.dohServer,
                        { placeholder: "/dns-query" },
                      )
                    : "") +
                  formsFeature.field(
                    "CORS 允许来源（每行一个）",
                    "panel.corsOrigins",
                    p.corsOrigins,
                    { area: true, rows: 2, wide: true, placeholder: "*" },
                  ) +
                  "</div>" +
                  formsFeature.toggle(
                    "允许私网 CORS 访问",
                    "panel.corsPrivateNetwork",
                    p.corsPrivateNetwork,
                  ),
              )
            : "",
          formsFeature.panelSwitch("启用面板 API", "panel.enabled", p.enabled),
        ) +
        (sg
          ? formsFeature.panel(
              "V2Ray 统计 API · v2ray_api",
              p.v2rayApiEnabled
                ? '<div class="fields">' +
                  formsFeature.field(
                    "监听地址 · listen",
                    "panel.v2rayListen",
                    p.v2rayListen || "127.0.0.1:10085",
                    { default: true },
                  ) +
                  "</div>" +
                  formsFeature.toggle(
                    "启用流量统计 · stats.enabled",
                    "panel.v2rayStatsEnabled",
                    p.v2rayStatsEnabled !== false,
                  )
                : "",
              formsFeature.panelSwitch("启用 V2Ray API", "panel.v2rayApiEnabled", p.v2rayApiEnabled),
            )
          : "");
    } else
      content = formsFeature.panel(
        "客户端内置面板",
        '<div class="hint">' +
          CLIENTS[client].name +
          " 不使用 Clash external-controller / secret。本版本不为它生成面板 API 字段。</div>",
      );
    return (
      layoutFeature.heading(
        "面板与访问控制。",
        "面板地址、Token 和客户端对应的 API 字段分别管理。",
      ) +
      layoutFeature.withInspector(
        content +
          (p.enabled || client === "xray"
            ? formsFeature.nativeExtensionPanel("panel", "面板")
            : ""),
      )
    );
  }

  return { inboundView, panelView };
}
