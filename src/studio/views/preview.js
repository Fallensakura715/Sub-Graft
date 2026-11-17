import { CLIENTS } from "../../shared/model.js";
import { icon, esc } from "../helpers.js";

export function createPreviewViews({
  state,
  forms: formsFeature,
  session: sessionFeature,
  layout: layoutFeature,
}) {
  function previewView() {
    if (state.previewKind === "section") return sectionPreviewView();
    const c = formsFeature.cfg(),
      pull = sessionFeature.currentPullUrl(),
      base = state.project.publicBaseUrl || location.origin,
      editingActions = state.previewEditMode
        ? formsFeature.button("取消", "cancel-preview-edit", "small") +
          formsFeature.button("保存", "save-preview-edit", "small primary")
        : formsFeature.button(
            "编辑",
            "begin-preview-edit",
            "small",
            state.compileResult?.text && !state.compileResult.errors.length
              ? ""
              : "disabled",
          );
    return (
      layoutFeature.heading(
        "检查，再导出。",
        "编译后的配置可下载，也可发布为客户端自动拉取的链接。",
        formsFeature.button(
          "生成模板预览",
          "preview-template",
          "",
          state.previewEditMode ? "disabled" : "",
        ) +
          formsFeature.button(
            "生成完整配置",
            "preview-full",
            "primary",
            state.previewEditMode ? "disabled" : "",
          ),
      ) +
      layoutFeature.withInspector(
        '<section class="panel"><div class="panel-head"><h2>' +
          CLIENTS[state.project.client].name +
          " · " +
          CLIENTS[state.project.client].ext +
          '</h2><div class="row">' +
          editingActions +
          formsFeature.button(
            "复制",
            "copy-config",
            "small",
            state.previewEditMode ? "disabled" : "",
          ) +
          formsFeature.button(
            icon("download") + "下载",
            "download-config",
            "small",
            state.previewEditMode ? "disabled" : "",
          ) +
          '</div></div><div id="compile-messages"></div>' +
          formsFeature.codeEditor(
            state.previewDraft,
            "preview",
            "preview",
            'id="config-preview" placeholder="点击“生成模板预览”或“生成完整配置”。"',
            24,
          ) +
          "</section>" +
          formsFeature.panel(
            "客户端拉取链接",
            '<label class="field"><span>公开站点根地址</span><input id="public-base-url" data-project-bind="publicBaseUrl" value="' +
              esc(base) +
              '" placeholder="https://config.example.com"><small>部署在本机以外时，填客户端能访问的 HTTPS 地址。</small></label><div class="inline-input"><input id="subscription-url" readonly value="' +
              esc(pull) +
              '" placeholder="发布后生成客户端订阅地址" aria-label="客户端拉取链接">' +
              formsFeature.button(
                "复制链接",
                "copy-subscription-url",
                "small",
                pull ? "" : "disabled",
              ) +
              '</div><div class="row">' +
              formsFeature.button(
                pull ? "更新链接" : "发布拉取链接",
                "publish-config",
                "primary",
              ) +
              (pull
                ? formsFeature.button(
                    "撤销",
                    "revoke-pull-link",
                    "small danger",
                  )
                : "") +
              '</div><p class="sensitive">链接包含访问令牌；配置保存在服务端，可用同一链接更新或撤销。</p>',
          ) +
          formsFeature.panel(
            "高级配置 · 当前客户端专用",
            '<p class="section-note">' +
              (["mihomo", "singbox"].includes(state.project.client)
                ? "填写 " +
                  (state.project.client === "mihomo" ? "YAML" : "JSON") +
                  " 对象，递归合并；数组整体替换。含节点或凭据的高级配置仅在本次会话保留。"
                : "填写原生 INI 配置段，相同键会覆盖，规则行追加。") +
              "</p>" +
              formsFeature.codeEditor(
                c.advanced,
                state.project.client === "mihomo"
                  ? "yaml"
                  : state.project.client === "singbox"
                    ? "json"
                    : "conf",
                "fragment",
                'data-bind="advanced"',
                10,
              ),
          ),
      )
    );
  }

  function sectionPreviewView() {
    const format = CLIENTS[state.project.client].ext,
      overridden =
        formsFeature.cfg().sectionOverrides?.[state.previewSection] !==
        undefined,
      editingActions = state.sectionEditMode
        ? formsFeature.button("取消", "cancel-section-edit", "small") +
          formsFeature.button("保存", "save-section-edit", "small primary")
        : formsFeature.button(
            "编辑",
            "begin-section-edit",
            "small",
            state.sectionPreviewResult?.errors?.length || !state.sectionDraft
              ? "disabled"
              : "",
          ) +
          formsFeature.button(
            "复制",
            "copy-section",
            "small",
            state.sectionDraft ? "" : "disabled",
          ) +
          formsFeature.button(
            icon("download") + "下载",
            "download-section",
            "small",
            state.sectionDraft ? "" : "disabled",
          );
    return (
      layoutFeature.heading(
        "本部分生成配置",
        layoutFeature.sectionName(state.previewSection) +
          " · 已包含当前模板配置",
        (overridden
          ? formsFeature.button(
              "恢复表单配置",
              "reset-section",
              "",
              state.sectionEditMode ? "disabled" : "",
            )
          : "") +
          formsFeature.button(
            "重新生成",
            "refresh-section",
            "",
            state.sectionEditMode ? "disabled" : "",
          ),
      ) +
      layoutFeature.withInspector(
        '<section class="panel"><div class="panel-head"><h2>' +
          CLIENTS[state.project.client].name +
          " · " +
          esc(layoutFeature.sectionName(state.previewSection)) +
          '</h2><div class="row">' +
          editingActions +
          "</div></div>" +
          (state.sectionPreviewResult?.errors?.length
            ? '<div class="panel-body">' +
              state.sectionPreviewResult.errors
                .map(
                  (message) =>
                    '<div class="hint error">' + esc(message) + "</div>",
                )
                .join("") +
              "</div>"
            : "") +
          (state.sectionPreviewResult?.warnings?.length
            ? '<div class="panel-body">' +
              state.sectionPreviewResult.warnings
                .map(
                  (message) =>
                    '<div class="hint warn">' + esc(message) + "</div>",
                )
                .join("") +
              "</div>"
            : "") +
          '<div class="panel-body section-code-body">' +
          (state.sectionDraft
            ? ""
            : '<div class="empty">当前客户端没有此部分的原生配置。</div>') +
          formsFeature.codeEditor(
            state.sectionDraft,
            format,
            "section-preview",
            'id="config-section-preview" placeholder="本部分暂无生成配置。"',
            20,
          ) +
          (state.sectionEditMode || overridden
            ? '<p class="section-note">保存后应用到本次会话的生成配置。可用“恢复表单配置”取消本部分的直接编辑。</p>'
            : "") +
          "</div></section>",
      )
    );
  }

  function openSectionPreviewModal() {
    const format = CLIENTS[state.project.client].ext,
      overridden =
        formsFeature.cfg().sectionOverrides?.[state.previewSection] !==
        undefined,
      errors = state.sectionPreviewResult?.errors || [],
      warnings = state.sectionPreviewResult?.warnings || [],
      actions = state.sectionEditMode
        ? formsFeature.button("取消", "cancel-section-edit") +
          formsFeature.button("保存", "save-section-edit", "primary")
        : formsFeature.button(
            "编辑",
            "begin-section-edit",
            "primary",
            state.sectionDraft && !errors.length ? "" : "disabled",
          ) +
          formsFeature.button(
            "复制",
            "copy-section",
            "small",
            state.sectionDraft ? "" : "disabled",
          ) +
          formsFeature.button(
            icon("download") + "下载",
            "download-section",
            "small",
            state.sectionDraft ? "" : "disabled",
          ),
      body =
        errors
          .map(
            (message) => '<div class="hint error">' + esc(message) + "</div>",
          )
          .join("") +
        warnings
          .map((message) => '<div class="hint warn">' + esc(message) + "</div>")
          .join("") +
        (state.sectionDraft
          ? ""
          : '<div class="empty">当前客户端没有此部分的原生配置。</div>') +
        formsFeature.codeEditor(
          state.sectionDraft,
          format,
          "section-preview",
          'id="config-section-preview" placeholder="本部分暂无生成配置。"',
          20,
        ) +
        (state.sectionEditMode || overridden
          ? '<p class="section-note">保存后应用到本次会话的生成配置。可用“恢复表单配置”取消本部分的直接编辑。</p>'
          : ""),
      footer = state.sectionEditMode
        ? actions
        : (overridden
            ? formsFeature.button("恢复表单配置", "reset-section")
            : "") +
          formsFeature.button("重新生成", "refresh-section") +
          formsFeature.button("关闭", "close-modal") +
          actions;
    layoutFeature.modal(
      CLIENTS[state.project.client].name +
        " · " +
        layoutFeature.sectionName(state.previewSection),
      body,
      footer,
      "section-preview",
    );
  }

  return { previewView, sectionPreviewView, openSectionPreviewModal };
}
