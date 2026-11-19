import { CLIENTS } from "../../shared/model.js";
import { esc } from "../helpers.js";

export function createNetworkViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function inboundView() {
    const c = formsFeature.cfg(),
      i = c.inbound,
      sg = state.project.client === "singbox";
    let content;
    if (["mihomo", "singbox"].includes(state.project.client)) {
      const inboundPanel = (entry, index) =>
        entry === "mixed"
          ? formsFeature.panel(
              "Mixed 入站",
              formsFeature.toggle(
                "启用 Mixed",
                "inbound.mixed",
                i.mixed,
                "HTTP 与 SOCKS 共用一个监听端口。",
              ) +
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
                      {
                        sensitive: true,
                      },
                    ) +
                    formsFeature.field(
                      "认证密码",
                      "inbound.password",
                      i.password,
                      {
                        type: "password",
                        sensitive: true,
                      },
                    ) +
                    "</div>"
                  : "") +
                (!sg
                  ? formsFeature.toggle(
                      "允许局域网连接",
                      "inbound.allowLan",
                      i.allowLan,
                    )
                  : ""),
              formsFeature.sortHandle("inbound.entries", index, " Mixed 入站"),
            )
          : formsFeature.panel(
              "TUN 虚拟网卡",
              formsFeature.toggle(
                "启用 TUN",
                "inbound.tun",
                i.tun,
                "运行客户端时需要相应的系统网络权限。",
              ) +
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
                          {
                            area: true,
                            default: true,
                          },
                        ) +
                        formsFeature.field(
                          "DNS 模式",
                          "inbound.dnsMode",
                          i.dnsMode,
                          {
                            options: ["hijack", "native", "disabled"],
                          },
                        )
                      : formsFeature.field(
                          "协议栈 · stack",
                          "inbound.stack",
                          i.stack,
                          {
                            options: ["mixed", "system", "gvisor"],
                          },
                        )) +
                    "</div>" +
                    formsFeature.toggle(
                      "自动路由",
                      "inbound.autoRoute",
                      i.autoRoute,
                    ) +
                    formsFeature.toggle(
                      "严格路由",
                      "inbound.strictRoute",
                      i.strictRoute,
                    )
                  : "") +
                (sg
                  ? '<div class="hint">sing-box 1.15 不使用 TUN stack 字段；网卡地址通过 address 配置。</div>'
                  : ""),
              formsFeature.sortHandle("inbound.entries", index, " TUN"),
            );
      const inboundEntries = formsFeature.uiEntryOrder("inboundEntries");
      content =
        '<div id="inbound-list">' +
        formsFeature.rowsWithAddEntry(
          "add-tun",
          "",
          "inbound.entries",
          inboundEntries.map(
            (entry, index) =>
              '<div class="sortable-card" data-sort-zone="inbound.entries" data-sort-index="' +
              index +
              '">' +
              inboundPanel(entry, index) +
              "</div>",
          ),
          inboundEntries.length,
        ) +
        formsFeature.nativeExtensionPanel("inbounds", "入站") +
        "</div>";
    } else
      content = formsFeature.panel(
        CLIENTS[state.project.client].name + " 网络接管",
        '<div class="hint">此客户端由应用管理系统 VPN 与本地代理监听。本编辑器不会向它写入 tun 或 mixed-in 对象。</div>',
      );
    return (
      layoutFeature.heading(
        "入站与网络接管。",
        CLIENTS[state.project.client].name + " 独立配置；预填值均可修改。",
      ) + layoutFeature.withInspector(content)
    );
  }

  function panelView() {
    const c = formsFeature.cfg(),
      p = c.panel,
      sg = state.project.client === "singbox";
    let content;
    if (["mihomo", "singbox"].includes(state.project.client)) {
      content = formsFeature.panel(
        sg ? "Clash API 兼容面板" : "外部控制器与面板",
        formsFeature.toggle("启用面板 API", "panel.enabled", p.enabled) +
          (p.enabled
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
              "</div>"
            : ""),
      );
    } else
      content = formsFeature.panel(
        "客户端内置面板",
        '<div class="hint">' +
          CLIENTS[state.project.client].name +
          " 不使用 Clash external-controller / secret。本版本不为它生成面板 API 字段。</div>",
      );
    return (
      layoutFeature.heading(
        "面板与访问控制。",
        "面板地址、Token 和客户端对应的 API 字段分别管理。",
      ) +
      layoutFeature.withInspector(
        content + (p.enabled ? formsFeature.nativeExtensionPanel("panel", "面板") : ""),
      )
    );
  }

  return { inboundView, panelView };
}
