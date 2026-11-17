import { templatesFor, CLIENTS } from "../../shared/model.js";
import { icon, esc } from "../helpers.js";

export function createSetupViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function templatesView(embedded = false) {
    const c = formsFeature.cfg(),
      list =
        state.templateTab === "builtin"
          ? templatesFor(state.project.client)
          : state.project.customTemplates.filter(
              (t) => t.client === state.project.client,
            );
    return (embedded ? (content) => content : layoutFeature.withInspector)(
      '<div class="tabs">' +
        formsFeature.button(
          "现成模板",
          "template-tab",
          "tab " + (state.templateTab === "builtin" ? "active" : ""),
          'data-tab="builtin"',
        ) +
        formsFeature.button(
          "我的模板",
          "template-tab",
          "tab " + (state.templateTab === "custom" ? "active" : ""),
          'data-tab="custom"',
        ) +
        '</div><div class="client-note">' +
        CLIENTS[state.project.client].name +
        (state.project.client === "singbox" ? " 1.15 · 不生成 TUN stack" : "") +
        ' 专用模板 · 切换客户端不会覆盖其他客户端的编辑内容</div><div class="template-grid">' +
        list
          .map(
            (t) =>
              '<article class="template-card ' +
              (c.templateId === t.id ? "selected" : "") +
              '"><div class="template-top"><span class="template-icon">' +
              icon(t.icon || "file") +
              "</span>" +
              (c.templateId === t.id
                ? '<span class="badge green">正在使用</span>'
                : '<span class="badge">' +
                  (state.templateTab === "builtin" ? "内置" : "个人模板") +
                  "</span>") +
              "</div><h2>" +
              esc(t.name) +
              "</h2><p>" +
              esc(t.description || "由当前客户端配置保存的个人模板。") +
              '</p><div class="template-tags">' +
              (t.tags || ["可编辑", "不含节点凭据"])
                .map((s) => "<span>" + esc(s) + "</span>")
                .join("") +
              "</div>" +
              formsFeature.button(
                c.templateId === t.id ? "继续编辑" : "使用此模板",
                c.templateId === t.id ? "rules-page" : "use-template",
                c.templateId === t.id ? "primary" : "",
                'data-id="' + t.id + '"',
              ) +
              "</article>",
          )
          .join("") +
        "</div>" +
        (list.length
          ? ""
          : '<div class="empty">还没有个人模板。先选择现成模板，编辑后即可保存。</div>') +
        (state.templateTab === "builtin"
          ? formsFeature.panel(
              "从空白配置开始",
              '<p class="section-note">分别编辑当前客户端的 DNS、分流、策略组、入站与原生扩展。</p>' +
                formsFeature.button(
                  "自定义配置",
                  "use-custom-template",
                  "secondary",
                ),
            )
          : "") +
        formsFeature.panel(
          "把这份配置变成自己的模板",
          '<div class="row between"><p class="muted">保留 DNS、规则和策略组，自动排除节点、Token 与证书。</p>' +
            formsFeature.button(
              icon("plus") + "保存为自定义模板",
              "save-template",
              "",
              c.templateId ? "" : "disabled",
            ) +
            "</div>",
        ) +
        '<p class="footer-note">FakeIP 与 RealIP 模板分别采用当前客户端支持的 DNS 行为。</p>',
    );
  }

  function subscriptionsView(embedded = false) {
    const c = formsFeature.cfg();
    return (
      (embedded
        ? '<div class="section-heading"><h2>订阅与节点</h2>' +
          formsFeature.button("粘贴 / 导入节点", "import-nodes", "small") +
          "</div>"
        : layoutFeature.heading(
            "接上你的订阅。",
            "后端解析节点，工作台负责配置编排。",
            formsFeature.button("粘贴 / 导入节点", "import-nodes"),
          )) +
      (embedded ? (content) => content : layoutFeature.withInspector)(
        formsFeature.panel(
          "SubConverter 后端",
          '<div class="field"><span>服务地址</span><input id="backend-url" data-project-bind="backend" value="' +
            esc(state.project.backend) +
            '"><small>默认连接本机 25500 端口，可填写自己的后端。</small></div><div class="row">' +
            formsFeature.button("检测连接", "check-backend") +
            '<span class="muted" id="backend-status"></span></div>',
        ) +
          formsFeature.panel(
            "订阅源",
            state.project.subscriptions
              .map(
                (s, i) =>
                  '<div class="subscription-row"><span class="subscription-index">订阅 ' +
                  (i + 1) +
                  "</span>" +
                  formsFeature.field(
                    "名称",
                    "@subscriptions." + i + ".name",
                    s.name,
                  ) +
                  formsFeature.field(
                    "订阅 URL",
                    "@subscriptions." + i + ".url",
                    s.url,
                    {
                      type: "password",
                      sensitive: true,
                    },
                  ) +
                  formsFeature.button(
                    "删除",
                    "delete-subscription",
                    "small ghost danger",
                    'data-index="' + i + '"',
                  ) +
                  "</div>",
              )
              .join("") +
              formsFeature.button(
                "+ 添加订阅源",
                "add-subscription",
                "add-dashed",
              ) +
              '<p class="sensitive">订阅链接仅在当前页面会话中保存。</p>',
            formsFeature.button(
              "获取 " + CLIENTS[state.project.client].name + " 节点",
              "fetch-nodes",
              "primary",
            ),
          ) +
          formsFeature.panel(
            "当前客户端节点 · " + c.nodes.length,
            c.nodes.length
              ? '<div class="file-list">' +
                  c.nodes
                    .map(
                      (n) =>
                        '<div class="file-row">' +
                        icon("network") +
                        "<span>" +
                        esc(n.name || n.tag) +
                        "<small>" +
                        esc(n.type || "原生节点") +
                        "</small></span></div>",
                    )
                    .join("") +
                  "</div>"
              : '<div class="empty">还没有节点。可以获取订阅，或粘贴客户端原生节点配置。</div>',
          ) +
          (c.nodeWarnings.length
            ? '<div class="hint warn">' +
              c.nodeWarnings.map(esc).join("<br>") +
              "</div>"
            : ""),
      )
    );
  }

  function settingsView() {
    return (
      layoutFeature.heading(
        "项目设置。",
        "配置项目包含每个客户端的独立设置。",
      ) +
      formsFeature.panel(
        "项目名称",
        '<label class="field"><span>名称</span><input data-project-bind="name" value="' +
          esc(state.project.name) +
          '"></label>',
      ) +
      formsFeature.panel(
        "备份与恢复",
        '<div class="row">' +
          formsFeature.button("普通备份", "export-project", "primary") +
          formsFeature.button("加密备份", "export-encrypted") +
          formsFeature.button("导入备份", "import-project") +
          '</div><p class="section-note">普通备份自动排除订阅 URL、节点、Token 和证书，不需要密码。加密备份保留完整项目，使用 AES-256-GCM 本地加密；密码不会上传。</p>',
      ) +
      formsFeature.panel(
        "编译选项",
        '<div class="fields">' +
          formsFeature.field(
            "日志级别",
            "logLevel",
            formsFeature.cfg().logLevel,
            {
              options: ["debug", "info", "warn", "error"],
            },
          ) +
          "</div>" +
          (["mihomo", "shadowrocket"].includes(state.project.client)
            ? formsFeature.toggle("IPv6", "ipv6", formsFeature.cfg().ipv6)
            : ""),
      )
    );
  }

  return { templatesView, subscriptionsView, settingsView };
}
