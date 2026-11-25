import { isEntryEnabled } from "../../shared/model.js";
import { esc, icon } from "../helpers.js";
import { isRemoteFragment } from "../remote.js";

export function createGroupViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function xrayOutboundsView() {
    const c = formsFeature.cfg();
    const o = (c.outbound ??= {});
    const active = formsFeature.currentTab("xray-outbounds", "outbounds");
    const heading =
      layoutFeature.heading(
        "代理出站",
        "",
        formsFeature.button(icon("plus") + "导入出站", "import-nodes", "small soft-primary"),
      ) +
      formsFeature.tabs(
        "xray-outbounds",
        "Xray 出站配置",
        [
          ["outbounds", "出站与基础策略"],
          ["balancers", "负载均衡 · Balancers"],
        ],
        active,
      );

    if (active === "balancers") {
      const balancers = c.balancers || [];
      const cards = balancers.map((b, i) =>
        formsFeature.entryCard({
          kind: "balancers",
          id: b.id ?? i,
          name: String(b.tag || "").trim() || "负载均衡器",
          preview:
            (b.strategy || "random") +
            " · " +
            String(b.selector || "").replace(/\s+/g, ", "),
          cardClass: "sortable-card",
          attrs:
            'data-motion-key="balancer:' +
            esc(b.id ?? i) +
            '" data-sort-zone="balancers" data-sort-index="' +
            i +
            '"',
          disabled: !isEntryEnabled(c, "balancers", b, i),
          barControl: formsFeature.entrySwitchControl("balancers", b, i),
          controls: formsFeature.button(
            "删除",
            "delete-balancer",
            "small ghost danger",
            'data-index="' + i + '"',
          ),
          editor:
            '<div class="fields">' +
            formsFeature.field("标签 · tag", "balancers." + i + ".tag", b.tag, {
              placeholder: "例如 balancer-proxy",
            }) +
            formsFeature.field(
              "回退标签 · fallbackTag（可选）",
              "balancers." + i + ".fallbackTag",
              b.fallbackTag,
              { placeholder: "全部不可用时的出站标签" },
            ) +
            formsFeature.field(
              "调度策略 · strategy",
              "balancers." + i + ".strategy",
              b.strategy || "random",
              {
                options: [
                  ["random", "随机"],
                  ["roundRobin", "轮询"],
                  ["leastPing", "最低延迟"],
                  ["leastLoad", "最低负载"],
                ],
                inline: true,
              },
            ) +
            formsFeature.field(
              "匹配出站前缀 · selector（每行一个）",
              "balancers." + i + ".selector",
              b.selector,
              {
                area: true,
                rows: 2,
                wide: true,
                placeholder: "填写出站 tag 前缀，留空不生效",
              },
            ) +
            "</div>",
        }),
      );
      return (
        heading +
        layoutFeature.withInspector(
          '<div id="balancers-list">' +
            formsFeature.rowsWithAddEntry("add-balancer", "", "balancers", cards, 0) +
            (balancers.length
              ? ""
              : '<div class="empty">还没有负载均衡器。使用 leastPing / leastLoad 时，请在「常规设置」中启用节点连接观测。</div>') +
            "</div>",
        )
      );
    }

    const nodeSummary = (node) => {
      const target =
        node.settings?.vnext?.[0] ||
        node.settings?.servers?.[0] ||
        node.settings;
      const addr = target?.address
        ? target.address + (target.port ? ":" + target.port : "")
        : "";
      const net = node.streamSettings?.network;
      const sec = node.streamSettings?.security;
      return [node.protocol, addr, net, sec && sec !== "none" ? sec : ""]
        .filter(Boolean)
        .join(" · ");
    };

    const nodesPanel = formsFeature.panel(
      "代理出站节点 · " + (c.nodes?.length || 0),
      c.nodes?.length
        ? '<ul class="xray-node-list">' +
          c.nodes
            .map(
              (node, index) =>
                '<li class="xray-node-row" data-motion-key="xray-node:' +
                esc((node.tag || "node") + ":" + index) +
                '">' +
                icon("network") +
                "<div><strong>" +
                esc(node.tag || "未命名出站") +
                "</strong><small>" +
                esc(nodeSummary(node)) +
                "</small></div>" +
                formsFeature.button(
                  "删除",
                  "delete-xray-node",
                  "small ghost danger",
                  'data-index="' + index + '" aria-label="删除出站"',
                ) +
                "</li>",
            )
            .join("") +
          '</ul><p class="section-note">首个代理出站将作为 Xray 默认出站（PROXY）。可在「订阅转换」刷新订阅或点击右上角导入原生 JSON 出站。</p>'
        : '<div class="empty">尚无代理出站节点。可在「订阅转换」添加订阅自动转换，或点击右上角「导入出站」粘贴原生 Xray JSON。</div>',
    );

    const directPanel = formsFeature.panel(
      "直连出站 · DIRECT (freedom)",
      '<div class="fields">' +
        formsFeature.field(
          "目标地址解析策略 · domainStrategy",
          "outbound.directDomainStrategy",
          o.directDomainStrategy || "AsIs",
          {
            options: [
              ["AsIs", "AsIs"],
              ["UseIP", "UseIP"],
              ["UseIPv4", "UseIPv4"],
              ["UseIPv6", "UseIPv6"],
            ],
            inline: true,
          },
        ) +
        "</div>" +
        formsFeature.disclosure(
          "xray-direct-fragment",
          "TCP / TLS 分片抗干扰 · fragment",
          formsFeature.toggle(
            "启用直连分片",
            "outbound.fragmentEnabled",
            o.fragmentEnabled,
          ) +
            (o.fragmentEnabled
              ? '<div class="fields">' +
                formsFeature.field(
                  "分片包范围 · packets",
                  "outbound.fragmentPackets",
                  o.fragmentPackets || "tlshello",
                  {
                    options: [
                      ["tlshello", "tlshello"],
                      ["1-3", "1-3"],
                      ["1-5", "1-5"],
                    ],
                    inline: true,
                  },
                ) +
                formsFeature.field(
                  "分片长度（字节）· length",
                  "outbound.fragmentLength",
                  o.fragmentLength || "100-200",
                ) +
                formsFeature.field(
                  "分片间隔（毫秒）· interval",
                  "outbound.fragmentInterval",
                  o.fragmentInterval || "10-20",
                ) +
                "</div>"
              : ""),
        ),
    );

    const rejectPanel = formsFeature.panel(
      "拦截出站 · REJECT (blackhole)",
      "",
      formsFeature.choiceSlider(
        "outbound.rejectResponse",
        o.rejectResponse || "none",
        [
          ["none", "静默丢弃 · none"],
          ["http", "返回 403 · http"],
        ],
        { label: "拦截响应类型 · response.type" },
      ),
    );

    const muxPanel = formsFeature.panel(
      "Mux 多路复用 · mux",
      '<p class="section-note">为未单独配置 mux 的代理节点统一附加多路复用参数（Vision/Reality 节点通常无需开启）。</p>' +
        (o.muxEnabled
          ? '<div class="fields">' +
            formsFeature.field(
              "最大并发数 · concurrency",
              "outbound.muxConcurrency",
              o.muxConcurrency ?? 8,
              { type: "number" },
            ) +
            formsFeature.field(
              "XUDP 并发数 · xudpConcurrency",
              "outbound.xudpConcurrency",
              o.xudpConcurrency ?? 16,
              { type: "number" },
            ) +
            formsFeature.field(
              "UDP 443 流量处理 · xudpProxyUDP443",
              "outbound.xudpProxyUDP443",
              o.xudpProxyUDP443 || "reject",
              {
                options: [
                  ["reject", "拒绝 · reject"],
                  ["allow", "允许 · allow"],
                  ["skip", "绕过 · skip"],
                ],
                inline: true,
              },
            ) +
            "</div>"
          : ""),
      formsFeature.panelSwitch("为代理出站启用 Mux", "outbound.muxEnabled", o.muxEnabled),
    );

    return (
      heading +
      layoutFeature.withInspector(
        nodesPanel +
          directPanel +
          rejectPanel +
          muxPanel +
          formsFeature.nativeExtensionPanel("groups", "代理出站"),
      )
    );
  }

  function groupsView() {
    const client = state.project.client;
    if (client === "xray") return xrayOutboundsView();

    const active = formsFeature.currentTab("groups", "local");
    const remote = (item) => isRemoteFragment(item, "groups");
    const heading =
      layoutFeature.heading("策略组") +
      formsFeature.tabs(
        "groups",
        "策略组配置",
        [
          ["local", "策略组"],
          ["remote", "远程代理"],
        ],
        active,
        active === "remote"
          ? formsFeature.button(
              icon("plus") + "添加",
              "add-extension",
              "soft-primary",
              'data-key="groups" data-remote="true"',
            )
          : "",
      );
    if (active === "remote")
      return (
        heading +
        layoutFeature.withInspector(
          formsFeature.nativeExtensionPanel("groups", "远程代理", remote) ||
            '<div class="empty">没有远程代理配置。点击右上角的「添加」录入原生配置片段。</div>',
        )
      );

    const groupTypeOptions =
      client === "singbox"
        ? [
            ["select", "手动选择"],
            ["url-test", "自动测速"],
          ]
        : [
            ["select", "手动选择"],
            ["url-test", "自动测速"],
            ["fallback", "故障转移"],
            ["load-balance", "负载均衡"],
          ];

    const c = formsFeature.cfg(),
      cards = c.groups.map((g, i) => {
        const p = "groups." + i + ".";
        let extra = "";
        if (client === "mihomo") {
          extra =
            (g.type === "load-balance"
              ? '<div class="fields">' +
                formsFeature.field(
                  "负载均衡策略 · strategy",
                  p + "strategy",
                  g.strategy || "consistent-hashing",
                  {
                    options: [
                      ["consistent-hashing", "一致性哈希"],
                      ["round-robin", "轮询"],
                      ["sticky-sessions", "会话粘滞"],
                    ],
                    inline: true,
                  },
                ) +
                "</div>"
              : "") +
            formsFeature.disclosure(
              "group-more-" + g.id,
              "更多策略组参数",
              '<div class="fields">' +
                (g.type === "url-test"
                  ? formsFeature.field(
                      "延迟容差（ms）· tolerance",
                      p + "tolerance",
                      g.tolerance,
                      { type: "number", placeholder: "150" },
                    )
                  : "") +
                (g.type !== "select"
                  ? formsFeature.field(
                      "测速超时（ms）· timeout",
                      p + "timeout",
                      g.timeout,
                      { type: "number", placeholder: "5000" },
                    )
                  : "") +
                formsFeature.field(
                  "节点筛选正则 · filter",
                  p + "filter",
                  g.filter,
                  { placeholder: "例如 (?i)香港|HK" },
                ) +
                formsFeature.field(
                  "排除节点正则 · exclude-filter",
                  p + "excludeFilter",
                  g.excludeFilter,
                  { placeholder: "例如 过期|剩余流量" },
                ) +
                formsFeature.field(
                  "引用远程代理集 · use（每行一个）",
                  p + "use",
                  g.use,
                  { area: true, rows: 2, wide: true, placeholder: "填写 proxy-providers 名称" },
                ) +
                "</div>" +
                (g.type !== "select"
                  ? formsFeature.toggle("惰性测速 · lazy", p + "lazy", g.lazy !== false)
                  : "") +
                formsFeature.toggle("面板隐藏 · hidden", p + "hidden", g.hidden) +
                formsFeature.toggle("禁用 UDP · disable-udp", p + "disableUdp", g.disableUdp),
            );
        } else if (client === "singbox") {
          extra = formsFeature.disclosure(
            "group-more-" + g.id,
            "更多出站组参数",
            '<div class="fields">' +
              (g.type === "select"
                ? formsFeature.field(
                    "默认选中成员 · default",
                    p + "defaultMember",
                    g.defaultMember,
                    { placeholder: "留空默认首个成员" },
                  )
                : formsFeature.field(
                    "延迟容差（ms）· tolerance",
                    p + "tolerance",
                    g.tolerance,
                    { type: "number", placeholder: "50" },
                  ) +
                  formsFeature.field(
                    "空闲超时 · idle_timeout",
                    p + "idleTimeout",
                    g.idleTimeout,
                    { placeholder: "30m" },
                  )) +
              "</div>" +
              formsFeature.toggle(
                "切换时断开已有连接 · interrupt_exist_connections",
                p + "interruptExistConnections",
                g.interruptExistConnections,
              ),
          );
        } else if (["loon", "shadowrocket", "quantumultx"].includes(client) && g.type === "url-test") {
          extra =
            '<div class="fields">' +
            formsFeature.field(
              "延迟容差（ms）· tolerance",
              p + "tolerance",
              g.tolerance,
              { type: "number", placeholder: "100" },
            ) +
            "</div>";
        }

        const memberPreview = [
          g.includeNodes ? "全部订阅节点" : "",
          g.members.join(", "),
        ]
          .filter(Boolean)
          .join(" + ");

        return formsFeature.entryCard({
          kind: "groups",
          id: g.id ?? i,
          name: String(g.name || "").trim() || g.type,
          preview: g.type + (memberPreview ? " · " + memberPreview : ""),
          cardClass: "sortable-card",
          attrs:
            'data-motion-key="group:' +
            esc(g.id ?? i) +
            '" data-sort-zone="groups" data-sort-index="' +
            i +
            '"',
          disabled: !isEntryEnabled(c, "groups", g, i),
          barControl: formsFeature.entrySwitchControl("groups", g, i),
          controls: formsFeature.button(
            "删除",
            "delete-group",
            "small ghost danger",
            'data-index="' + i + '"',
          ),
          editor:
            '<div class="fields">' +
            formsFeature.field("策略组名称", p + "name", g.name, { wide: true }) +
            formsFeature.field("组类型", p + "type", g.type, {
              options: groupTypeOptions,
              rerender: true,
              inline: true,
            }) +
            "</div>" +
            formsFeature.toggle(
              "包含当前订阅全部节点",
              p + "includeNodes",
              g.includeNodes,
            ) +
            formsFeature.field(
              "额外成员 · 每行一个",
              p + "members",
              g.members.join("\n"),
              { area: true, placeholder: "填写 DIRECT 或其他策略组名称（每行一个）" },
            ) +
            (g.type !== "select"
              ? '<div class="fields">' +
                (client !== "quantumultx"
                  ? formsFeature.field("测速 URL", p + "url", g.url)
                  : "") +
                formsFeature.field("测速间隔（秒）", p + "interval", g.interval, {
                  type: "number",
                }) +
                "</div>"
              : "") +
            extra,
        });
      });
    return (
      heading +
      layoutFeature.withInspector(
        '<div id="groups-list">' +
          formsFeature.rowsWithAddEntry("add-group", "", "groups", cards, 0) +
          formsFeature.nativeExtensionPanel(
            "groups",
            "策略组与出站",
            (item) => !remote(item),
          ) +
          "</div>",
      )
    );
  }

  return { groupsView };
}
