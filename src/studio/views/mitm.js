import { prepareMitmEntries, CLIENTS } from "../../shared/model.js";
import { esc } from "../helpers.js";

export function createMitmViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function mitmHostValues() {
    return String(formsFeature.cfg().mitm.hostname || "")
      .split(/[\r\n,]+/)
      .map((value) => value.trim())
      .filter(Boolean);
  }

  function mitmView() {
    const c = prepareMitmEntries(formsFeature.cfg(), state.project.client),
      m = c.mitm;
    let content;
    if (!CLIENTS[state.project.client].mitm)
      content = formsFeature.panel(
        "当前客户端没有原生 MITM 模块",
        '<p class="muted">MITM 与 HTTPS 解密只会输出到支持该配置语法的客户端。</p>',
      );
    else {
      const currentTab = ["rewrite", "hostnames", "certificate"].includes(
        c.mitmTab,
      )
        ? c.mitmTab
        : "rewrite";
      const tabs =
        '<div class="tabs mitm-tabs">' +
        [
          ["rewrite", "重写与本地配置"],
          ["hostnames", "Hostnames"],
          ["certificate", "CA 配置"],
        ]
          .map(
            ([id, label]) =>
              '<button type="button" class="tab ' +
              (currentTab === id ? "active" : "") +
              '" data-action="mitm-tab" data-tab="' +
              id +
              '">' +
              label +
              "</button>",
          )
          .join("") +
        "</div>";
      const hosts = mitmHostValues();
      if (state.pendingMitmHost)
        hosts.splice(
          Math.max(
            0,
            Math.min(hosts.length, state.pendingMitmHostIndex ?? hosts.length),
          ),
          0,
          "",
        );
      const hostRows = hosts.map(
        (hostname, index) =>
          '<div class="server-card mitm-host-card" data-sort-zone="mitm.hostnames" data-sort-index="' +
          index +
          '"><div class="row between server-title">' +
          formsFeature.sortHandle("mitm.hostnames", index, " MITM 主机名") +
          "<h3>" +
          esc(hostname || "新主机名") +
          '</h3><div class="row">' +
          formsFeature.button(
            "↑",
            "mitm-host-up",
            "order-btn",
            'data-index="' +
              index +
              '" aria-label="上移主机名" ' +
              (index === 0 || !hostname ? "disabled" : ""),
          ) +
          formsFeature.button(
            "↓",
            "mitm-host-down",
            "order-btn",
            'data-index="' +
              index +
              '" aria-label="下移主机名" ' +
              (index === hosts.length - 1 || !hostname ? "disabled" : ""),
          ) +
          formsFeature.button(
            "删除",
            "delete-mitm-host",
            "small ghost danger",
            'data-index="' + index + '"',
          ) +
          '</div></div><label class="field"><span>主机名</span><input data-mitm-host-index="' +
          index +
          '" value="' +
          esc(hostname) +
          '" placeholder="例如 *.example.com"></label></div>',
      );
      const certificatePanel = () =>
        formsFeature.panel(
          "HTTPS 解密",
          formsFeature.toggle(
            "启用 MITM",
            "mitm.enabled",
            m.enabled,
            "只匹配上方主机名单。",
          ) +
            formsFeature.field(
              "PKCS#12 / p12 · Base64（可选）",
              "mitm.p12",
              m.p12,
              { area: true, sensitive: true },
            ) +
            formsFeature.field("证书密码", "mitm.passphrase", m.passphrase, {
              type: "password",
              sensitive: true,
            }) +
            '<p class="sensitive">证书私钥不会写入本地自动保存。发布完整配置时会包含当前填入的证书。</p>',
        );
      content =
        tabs +
        '<div id="mitm-list">' +
        (currentTab === "hostnames"
          ? '<div id="mitm-hosts">' +
            formsFeature.rowsWithAddEntry(
              "add-mitm-host",
              "",
              "mitm.hostnames",
              hostRows,
              0,
            ) +
            "</div>"
          : "") +
        (currentTab === "rewrite"
          ? formsFeature.nativeExtensionPanel("mitm", "重写源与本地配置")
          : "") +
        (currentTab === "certificate"
          ? '<div id="mitm-panels">' + certificatePanel() + "</div>"
          : "") +
        "</div>";
    }
    return (
      layoutFeature.heading(
        "MITM 与重写。",
        CLIENTS[state.project.client].name +
          " 的专用配置，不跨客户端复用语法。",
      ) + layoutFeature.withInspector(content)
    );
  }

  return { mitmHostValues, mitmView };
}
