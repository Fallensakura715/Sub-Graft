import { esc } from "../helpers.js";
import { CLIENTS } from "../../shared/model.js";

export function createDnsViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function dnsView() {
    const c = formsFeature.cfg(),
      d = c.dns;
    let content;
    if (state.project.client === "singbox") {
      const active = formsFeature.currentTab("singbox-dns", c.dnsTab === "rules" ? "rules" : "servers");
      content = formsFeature.tabs("singbox-dns", "DNS 配置", [["servers", "DNS 服务器"], ["rules", "DNS 规则"]], active) +
        (active === "servers" ? singServers() : singDNSRules());
    } else if (state.project.client === "mihomo") {
      const active = formsFeature.currentTab("mihomo-dns", "general");
      content = formsFeature.tabs("mihomo-dns", "Mihomo DNS 配置", [
        ["general", "常规"], ["resolvers", "解析器"], ["policies", "域名策略"],
      ], active);
      if (active === "resolvers") content += mihomoResolvers();
      else if (active === "policies") content += formsFeature.panel(
          "按域名指定解析器",
          formsFeature.rowsWithAddEntry(
            "add-dns-policy",
            "",
            "dns.policies",
            d.policies.map(
              (r, i) =>
                '<div class="server-card" data-sort-zone="dns.policies" data-sort-index="' +
                i +
                '"><div class="row between server-title"><h3>' +
                esc(formsFeature.ruleDisplayName(r, "dns.policies")) +
                '</h3><div class="row">' +
                formsFeature.button(
                  "↑",
                  "dns-row-up",
                  "order-btn",
                  'data-kind="dns.policies" data-index="' +
                    i +
                    '" aria-label="上移 DNS 策略"',
                ) +
                formsFeature.button(
                  "↓",
                  "dns-row-down",
                  "order-btn",
                  'data-kind="dns.policies" data-index="' +
                    i +
                    '" aria-label="下移 DNS 策略"',
                ) +
                '</div></div><div class="fields">' +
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
                "</div>" +
                formsFeature.button(
                  "删除",
                  "delete-dns-policy",
                  "small ghost danger",
                  'data-index="' + i + '"',
                ) +
                "</div>",
            ),
            0,
          ),
        );
      else content += formsFeature.panel(
        "基础设置",
        '<div class="dns-toggles">' +
          formsFeature.toggle("启用 DNS", "dns.enabled", d.enabled) +
          formsFeature.toggle("DNS 遵循路由规则", "dns.respectRules", d.respectRules) +
          '</div><div class="fields">' +
          formsFeature.field("监听地址", "dns.listen", d.listen, { default: true }) +
          formsFeature.field("解析模式", "dns.mode", d.mode, {
            options: [["redir-host", "真实 IP · redir-host"], ["fake-ip", "FakeIP"]],
            rerender: true,
          }) + "</div>",
      ) + (d.mode === "fake-ip" ? formsFeature.panel(
        "FakeIP 地址与过滤",
        '<div class="fields">' +
          formsFeature.field("IPv4 地址段", "dns.fakeip", d.fakeip, { default: true }) +
          formsFeature.field("IPv6 地址段（可选）", "dns.fakeip6", d.fakeip6) +
          formsFeature.field("FakeIP 过滤列表", "dns.fakeFilter", d.fakeFilter, { area: true, wide: true }) +
          "</div>",
      ) : "");
    } else if (state.project.client === "loon") {
      content = formsFeature.panel(
        "Loon DNS",
        '<div class="fields">' +
          formsFeature.field(
            "IP 模式 · ip-mode",
            "dns.ipMode",
            d.ipMode || "v4-only",
            {
              options: ["v4-only", "dual", "prefer-v4", "prefer-v6", "v6-only"],
              wide: true,
            },
          ) +
          formsFeature.dnsTextServerList("dns.servers", "dns-server") +
          formsFeature.field("doh-server", "dns.doh", d.doh, { wide: true }) +
          formsFeature.field("doq-server", "dns.doq", d.doq, { wide: true }) +
          formsFeature.field("[Host] 域名映射", "dns.hosts", d.hosts, {
            area: true,
            wide: true,
          }) +
          "</div>",
      );
    } else if (state.project.client === "quantumultx") {
      content = formsFeature.panel(
        "Quantumult X · [dns]",
        '<div class="fields">' +
          formsFeature.dnsTextServerList("dns.servers", "server · 每行一个") +
          formsFeature.field("doh-server", "dns.doh", d.doh, { wide: true }) +
          formsFeature.field("原生 DNS 规则", "dns.policies", d.policies, {
            area: true,
            wide: true,
            help: "例如 server = 223.5.5.5/*.example.cn",
          }) +
          "</div>" +
          formsFeature.toggle("忽略系统 DNS", "dns.noSystem", d.noSystem) +
          formsFeature.toggle("不解析 IPv6", "dns.noIpv6", d.noIpv6),
      );
    } else {
      content = formsFeature.panel(
        "Shadowrocket DNS",
        '<div class="fields">' +
          formsFeature.dnsTextServerList("dns.servers", "dns-server") +
          formsFeature.field(
            "fallback-dns-server",
            "dns.fallback",
            d.fallback,
            {
              wide: true,
            },
          ) +
          formsFeature.field("[Host] 域名映射", "dns.hosts", d.hosts, {
            area: true,
            wide: true,
          }) +
          "</div>",
      );
    }
    return (
      layoutFeature.heading(
        "DNS，各用各的语法。",
        CLIENTS[state.project.client].name +
          " 的设置独立保存，不会套用其他客户端字段。",
      ) +
      layoutFeature.withInspector(
        content + formsFeature.nativeExtensionPanel("dns", "DNS"),
      )
    );
  }

  function mihomoResolvers() {
    const resolvers = [
      ["nameservers", "上游解析器", "常规域名"],
      ["defaultNameservers", "引导解析器", "DNS 服务器域名"],
      ["proxyNameservers", "节点解析器", "代理节点域名"],
      ["fallback", "备用解析器", "备用查询"],
    ];
    return '<div class="resolver-workspace"><div class="resolver-grid">' + resolvers.map(([key, title, purpose]) => {
      const path = "dns." + key;
      return '<section class="resolver-group" aria-labelledby="resolver-' + key + '"><header class="resolver-group-title"><h2 id="resolver-' + key + '">' + title +
        '</h2><span class="resolver-count">' + formsFeature.dnsTextServerValues(path).length + '</span><small>' + purpose + '</small></header>' +
        formsFeature.dnsTextServerList(path, title, { hideLabel: true }) + '</section>';
    }).join('') + '</div></div>';
  }

  function singServers() {
    const d = formsFeature.cfg().dns;
    return (
      formsFeature.panel(
        "DNS 服务器",
        formsFeature.rowsWithAddEntry(
          "add-dns-server",
          "",
          "dns.servers",
          d.servers.map((s, i) => {
            const p = "dns.servers." + i + ".";
            return (
              '<div class="server-card" data-sort-zone="dns.servers" data-sort-index="' +
              i +
              '"><div class="row between server-title"><h3>' +
              esc(String(s.tag || "").trim() || s.type || s.server) +
              '</h3><div class="row">' +
              formsFeature.button(
                "↑",
                "dns-row-up",
                "order-btn",
                'data-kind="dns.servers" data-index="' +
                  i +
                  '" aria-label="上移 DNS 服务器"',
              ) +
              formsFeature.button(
                "↓",
                "dns-row-down",
                "order-btn",
                'data-kind="dns.servers" data-index="' +
                  i +
                  '" aria-label="下移 DNS 服务器"',
              ) +
              formsFeature.button(
                "删除",
                "delete-dns-server",
                "small ghost danger",
                'data-index="' + i + '"',
              ) +
              '</div></div><div class="fields">' +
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
                  ["fakeip", "FakeIP"],
                ],
                rerender: true,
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
                      s.detour,
                      {
                        options: [
                          ["", "默认"],
                          ...formsFeature
                            .policies()
                            .filter((x) => x !== "REJECT"),
                        ],
                      },
                    ) +
                    formsFeature.field(
                      "域名解析器",
                      p + "resolver",
                      s.resolver,
                      {
                        options: [
                          ["", "使用路由默认值"],
                          ...d.servers
                            .filter((x) => x.id !== s.id && x.type !== "fakeip")
                            .map((x) => x.tag),
                        ],
                      },
                    )) +
              "</div></div>"
            );
          }),
          0,
        ),
      ) +
      formsFeature.panel(
        "默认解析设置",
        '<div class="fields">' +
          formsFeature.field("默认服务器 · final", "dns.final", d.final, {
            options: d.servers.map((s) => s.tag),
          }) +
          formsFeature.field(
            "解析策略 · strategy",
            "dns.strategy",
            d.strategy,
            {
              options: ["prefer_ipv4", "prefer_ipv6", "ipv4_only", "ipv6_only"],
            },
          ) +
          "</div>" +
          formsFeature.toggle("DNS 缓存", "dns.cache", d.cache) +
          formsFeature.toggle("反向映射", "dns.reverse", d.reverse),
      )
    );
  }

  function singDNSRules() {
    const d = formsFeature.cfg().dns;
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
                  r.id +
                  '" data-sort-zone="dns.rules" data-sort-index="' +
                  i +
                  '"',
                stateKey: formsFeature.entryKey("dns.rules", r.id),
                nameAttrs: 'data-bind="dns.rules.' + i + '.name"',
                editorAttrs: 'data-bind="dns.rules.' + i + '.values"',
                scope: "dns-rule",
                summaryName: formsFeature.ruleDisplayName(r, "dns.rules"),
                actionsWidth: 136,
                controls:
                  formsFeature.button(
                    "↑",
                    "dns-up",
                    "order-btn",
                    'data-index="' +
                      i +
                      '" aria-label="上移 DNS 规则" ' +
                      (i === 0 ? "disabled" : ""),
                  ) +
                  formsFeature.button(
                    "↓",
                    "dns-down",
                    "order-btn",
                    'data-index="' +
                      i +
                      '" aria-label="下移 DNS 规则" ' +
                      (i === d.rules.length - 1 ? "disabled" : ""),
                  ) +
                  formsFeature.button(
                    "删除",
                    "delete-dns-rule",
                    "small ghost danger",
                    'data-index="' + i + '"',
                  ),
              })
            : '<div class="server-card" data-dns-rule-id="' +
              r.id +
              '" data-sort-zone="dns.rules" data-sort-index="' +
              i +
              '"><div class="row between server-title"><h3>' +
              esc(formsFeature.ruleDisplayName(r, "dns.rules")) +
              '</h3><div class="row">' +
              formsFeature.button(
                "↑",
                "dns-up",
                "small",
                'data-index="' + i + '" aria-label="上移 DNS 规则"',
              ) +
              formsFeature.button(
                "↓",
                "dns-down",
                "small",
                'data-index="' + i + '" aria-label="下移 DNS 规则"',
              ) +
              formsFeature.button(
                "删除",
                "delete-dns-rule",
                "small ghost danger",
                'data-index="' + i + '"',
              ) +
              '</div></div><div class="fields">' +
              formsFeature.field(
                "匹配字段",
                "dns.rules." + i + ".type",
                r.type,
                {
                  rerender: true,
                  options: [
                    ["domain_suffix", "domain_suffix（域名后缀）"],
                    ["domain", "domain（完整域名）"],
                    ["domain_keyword", "domain_keyword（域名关键词）"],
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
              formsFeature.field(
                "动作",
                "dns.rules." + i + ".action",
                r.action,
                {
                  options: [
                    ["route", "指定 DNS 服务器"],
                    ["reject", "拒绝"],
                  ],
                  rerender: true,
                },
              ) +
              formsFeature.field(
                "匹配内容 · 每行一个",
                "dns.rules." + i + ".values",
                r.values,
                { area: true },
              ) +
              (r.action === "route"
                ? formsFeature.field(
                    "目标 DNS 服务器",
                    "dns.rules." + i + ".server",
                    r.server,
                    { options: d.servers.map((s) => s.tag) },
                  )
                : "") +
              "</div></div>",
        ),
        0,
      ) +
      "</div>" +
      '<div class="hint">DNS 规则与流量分流分别管理。规则集 tag 可以在生成配置的 rule_set 中查看。</div>'
    );
  }

  return { dnsView, singServers, singDNSRules };
}
