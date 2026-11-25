import { prepareMitmEntries, CLIENTS, isEntryEnabled } from "../../shared/model.js";
import { isRemoteFragment } from "../remote.js";
import { esc, icon } from "../helpers.js";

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
      const currentTab = formsFeature.currentTab("mitm", c.mitmTab || "rewrite");
      const remote = (item) => isRemoteFragment(item, "mitm");
      const tabs = formsFeature.tabs(
        "mitm",
        "MITM 与重写",
        [
          ["rewrite", "本地重写"],
          ["remote", "远程模块"],
          ["hostnames", "主机名"],
          ["certificate", "CA 配置"],
        ],
        currentTab,
        ["remote", "rewrite"].includes(currentTab)
          ? formsFeature.button(
              icon("plus") + "添加",
              "add-extension",
              "soft-primary",
              'data-key="mitm"' + (currentTab === "remote" ? ' data-remote="true"' : ""),
            )
          : "",
      );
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
      const hostRows = hosts.map((hostname, index) => {
        const enabled = hostname
          ? isEntryEnabled(c, "mitm.hostnames", hostname, index)
          : true;
        return formsFeature.entryCard({
          kind: "mitm.hostnames",
          id: hostname || index,
          name: hostname || "新主机名",
          preview: hostname ? "MITM 主机名" : "填写要匹配的域名",
          cardClass: "server-card mitm-host-card",
          attrs:
            'data-motion-key="mitm-host:' +
            esc(hostname || "pending-" + index) +
            '" data-sort-zone="mitm.hostnames" data-sort-index="' +
            index +
            '"',
          disabled: !enabled,
          actionsWidth: hostname ? 80 : 44,
          barControl: hostname
            ? formsFeature.entrySwitchControl("mitm.hostnames", hostname, index)
            : "",
          controls: formsFeature.button(
            "删除",
            "delete-mitm-host",
            "small ghost danger",
            'data-index="' + index + '"',
          ),
          editor:
            '<label class="field"><span>主机名</span><input data-mitm-host-index="' +
            index +
            '" value="' +
            esc(hostname) +
            '" placeholder="例如 *.example.com"></label>',
        });
      });
      const certificatePanel = () =>
        formsFeature.panel(
          "HTTPS 解密",
          m.enabled
            ? formsFeature.toggle(
                "跳过服务端证书校验 · skip-server-cert-verify",
                "mitm.skipCertVerify",
                m.skipCertVerify,
              ) +
              (["loon", "shadowrocket"].includes(state.project.client)
                ? formsFeature.toggle("启用 HTTP/2 解密 · h2", "mitm.h2", m.h2)
                : "") +
              '<div class="fields">' +
              formsFeature.field(
                "PKCS#12 / p12 · Base64（可选）",
                "mitm.p12",
                m.p12,
                {
                  area: true,
                  wide: true,
                  sensitive: true,
                  placeholder: "仅当前会话保留，发布完整配置会包含；只解密「主机名」标签页中的域名",
                },
              ) +
              formsFeature.field("证书密码", "mitm.passphrase", m.passphrase, {
                type: "password",
                wide: true,
                sensitive: true,
                placeholder: "证书私钥密码（仅当前会话保留）",
              }) +
              "</div>"
            : '<p class="section-note">已关闭 MITM HTTPS 解密；开启后可配置证书与解密选项。</p>',
          formsFeature.panelSwitch("启用 MITM", "mitm.enabled", m.enabled),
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
          ? formsFeature.nativeExtensionPanel("mitm", "本地重写", (item) => !remote(item)) ||
            '<div class="empty">没有本地重写配置。</div>'
          : "") +
        (currentTab === "remote"
          ? formsFeature.nativeExtensionPanel("mitm", "远程模块", remote) ||
            '<div class="empty">没有远程模块。点击右上角的「添加」录入原生配置片段。</div>'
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
